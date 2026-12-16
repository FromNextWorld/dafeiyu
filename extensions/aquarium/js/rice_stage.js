import { Live2DEngine } from '../live2d-rig/core/engine.js';
import { PetPhysicsSystem, OneEuroFilter, clamp } from '../live2d-rig/core/physics.js';
import {
  Live2DRigKernel,
  NaturalBlinkController,
  TAP_CONTACT_PHASE,
  PUSH_CONTACT_PHASE,
  normalizeState,
  normalizeFacing,
  normalizeMood,
  loadManifestAndLayers,
  evaluateChoreography,
  lerp,
} from '../live2d-rig/core/rig-kernel.js';
import { buildBowlSvgMarkup } from './rice_bowl_svg.js';

const ASSETS_BASE_URL = './live2d-rig/assets/parts/';
const urlParams = new URLSearchParams(window.location.search);
const isCleanMode = urlParams.get('clean') === '1' || urlParams.get('clean') === 'true';
if (isCleanMode) {
  document.body.classList.add('clean-mode');
}

const runtimeErrors = [];
window.addEventListener('error', (e) => {
  runtimeErrors.push(String(e.message || e.error || 'Unknown error'));
});
window.addEventListener('unhandledrejection', (e) => {
  runtimeErrors.push(String(e.reason || 'Unhandled rejection'));
});

let readyResolve = null;
const readyPromise = new Promise((res) => { readyResolve = res; });
let bridgeImpl = null;
let queuedPose = null;

window.dafeiyuLive2D = {
  probeCapabilities: () => (bridgeImpl ? bridgeImpl.probeCapabilities() : {
    ok: false,
    ready: false,
    webgl2: false,
    stencilBits: 0,
    alpha: true,
    renderer: '',
    vendor: '',
    partsLoaded: 0,
    manifestParts: 27,
    missingTextures: 0,
    dpr: window.devicePixelRatio || 1,
    dprCap: 2.0,
    glError: 0,
    errors: [...runtimeErrors],
  }),
  setPose: (pose = {}) => (bridgeImpl ? bridgeImpl.setPose(pose) : ((queuedPose = { ...(queuedPose || {}), ...pose }), { queued: true })),
  setMouthOpen: (v) => (bridgeImpl ? bridgeImpl.setMouthOpen(v) : v),
  getContact: (st, phase, facing) => (bridgeImpl ? bridgeImpl.getContact(st, phase, facing) : null),
  setDprCap: (cap) => (bridgeImpl ? bridgeImpl.setDprCap(cap) : cap),
  setCamera: (cam) => (bridgeImpl ? bridgeImpl.setCamera(cam) : null),
  getErrors: () => [...runtimeErrors],
  whenReady: () => readyPromise,
};

const dom = {
  canvas: document.getElementById('gl-canvas'),
  stageEpPill: document.getElementById('stageEpPill'),
  stagePicksPill: document.getElementById('stagePicksPill'),
  chewSuspensePill: document.getElementById('chewSuspensePill'),
  chewSuspenseText: document.getElementById('chewSuspenseText'),
  chewProgressFill: document.getElementById('chewProgressFill'),
  stageSpeechBubble: document.getElementById('stageSpeechBubble'),
  notebookCard: document.getElementById('notebookCard'),
  notebookTitle: document.getElementById('notebookTitle'),
  notebookSubtitle: document.getElementById('notebookSubtitle'),
  notebookAdvice: document.getElementById('notebookAdvice'),
  notebookUserTag: document.getElementById('notebookUserTag'),
  notebookQuote: document.getElementById('notebookQuote'),
  notebookStamp: document.getElementById('notebookStamp'),
  tableBowlsRow: document.getElementById('tableBowlsRow'),
  spoonProp: document.getElementById('spoonProp'),
  xixiCharacterBox: document.getElementById('xixiCharacterBox'),
  fxSpicySteam: document.getElementById('fxSpicySteam'),
  fxStarL: document.getElementById('fxStarL'),
  fxStarR: document.getElementById('fxStarR'),
  fxTearL: document.getElementById('fxTearL'),
  fxTearR: document.getElementById('fxTearR'),
  webglCapPill: document.getElementById('webglCapPill'),
  eatBtn1: document.getElementById('eatBtn1'),
  eatBtn2: document.getElementById('eatBtn2'),
  eatBtn3: document.getElementById('eatBtn3'),
  newRoundBtn: document.getElementById('newRoundBtn'),
};

let stageSnapshot = null;
let lastProjectedEyes = {
  left: [0.42, 0.38],
  right: [0.58, 0.38],
  mouth: [0.50, 0.44],
};
let stageMode = 'idle'; // 'idle' | 'chewing' | 'chicken_leg' | 'wasabi'
let activeBowlFocus = 2;
let chewLocalStartMs = 0;
let chewDurationMs = 1500;

function applyNotebookDom(nb) {
  if (!nb) return;
  dom.notebookTitle.textContent = nb.title || '📒 希希小本本';
  dom.notebookSubtitle.textContent = nb.subtitle || '第一顿：凭本鱼直觉盲吃！';

  const hasAdvice = Boolean(nb.targetUser || nb.commentQuote);
  dom.notebookAdvice.classList.toggle('rc-hidden', !hasAdvice);
  if (hasAdvice) {
    const plat = nb.platform || 'B站';
    dom.notebookUserTag.textContent = nb.targetUser ? `【${plat}】@${nb.targetUser}` : `【${plat}】热心指路`;
    dom.notebookQuote.textContent = nb.commentQuote ? `“${nb.commentQuote}”` : '';
  }

  const stamped = Boolean(nb.grudgeStamped);
  dom.notebookStamp.textContent = nb.stampText || '【记仇！坑鱼大坏蛋】';
  dom.notebookStamp.classList.toggle('rc-hidden', !stamped);
  dom.notebookCard.classList.toggle('grudge-pop', stamped);
}

function renderBowlsDom(data) {
  dom.tableBowlsRow.innerHTML = '';
  for (const b of data.bowls || []) {
    const slot = document.createElement('div');
    slot.className = 'stage-bowl-slot';
    slot.dataset.bowlId = String(b.bowlId);
    if (b.state === 'chewing') slot.classList.add('chewing');
    if (b.state === 'chicken_leg') slot.classList.add('revealed-chicken');
    if (b.state === 'wasabi') slot.classList.add('revealed-wasabi');

    const art = document.createElement('div');
    art.className = 'stage-bowl-art';
    art.innerHTML = buildBowlSvgMarkup(b.state, `stage_${b.bowlId}`);

    const label = document.createElement('div');
    label.className = 'stage-bowl-label';
    if (b.state === 'chicken_leg') label.textContent = `${b.label} · 🍗 大鸡腿！`;
    else if (b.state === 'wasabi') label.textContent = `${b.label} · 🟢 绿芥末！！`;
    else if (b.state === 'chewing') label.textContent = `${b.label} · 🥄 品尝中…`;
    else label.textContent = b.label;

    slot.append(art, label);
    dom.tableBowlsRow.appendChild(slot);
  }
}

function applyStageSnapshot(data) {
  if (!data || !data.ok) return;
  stageSnapshot = data;

  dom.stageEpPill.textContent = `🍚 ${data.episodeLabel} · 27 部件 WebGL2`;
  dom.stagePicksPill.textContent = `已吃 ${data.picksUsed} / ${data.maxPicks} 碗`;
  applyNotebookDom(data.notebook);
  renderBowlsDom(data);

  const canEatMore = !data.roundCompleted && !data.chewing && data.picksRemaining > 0;
  const eatenIds = new Set((data.bowls || []).filter((b) => b.eaten).map((b) => b.bowlId));
  [
    [1, dom.eatBtn1],
    [2, dom.eatBtn2],
    [3, dom.eatBtn3],
  ].forEach(([id, btn]) => {
    if (!btn) return;
    btn.disabled = !canEatMore || eatenIds.has(id);
  });

  dom.stageSpeechBubble.classList.remove('mood-wasabi', 'mood-chicken');

  if (data.chewing) {
    if (stageMode !== 'chewing' || activeBowlFocus !== data.chewing.bowlId) {
      chewLocalStartMs = performance.now();
    }
    stageMode = 'chewing';
    activeBowlFocus = data.chewing.bowlId;
    chewDurationMs = data.chewing.durationMs || 1500;
    dom.chewSuspensePill.classList.remove('rc-hidden');
    dom.chewSuspenseText.textContent = data.chewing.caption || '🥄 挖了一大勺白饭…嚼嚼嚼 (1.5s)';
    dom.spoonProp.classList.add('visible');
    dom.stageSpeechBubble.textContent = `唔…先尝尝 ${data.chewing.label}！希望里面藏着香喷喷的大鸡腿……`;
    return;
  }

  dom.chewSuspensePill.classList.add('rc-hidden');
  dom.spoonProp.classList.remove('visible');

  const lastEvt = data.lastEvent || {};
  const revealedBowls = (data.bowls || []).filter((b) => b.eaten);
  const wasabiBowl = revealedBowls.find((b) => b.revealedFilling === 'wasabi');
  const chickenBowl = revealedBowls.find((b) => b.revealedFilling === 'chicken_leg');

  if (lastEvt.filling === 'wasabi' || (wasabiBowl && data.roundOutcome === 'lose_wasabi')) {
    stageMode = 'wasabi';
    activeBowlFocus = (wasabiBowl && wasabiBowl.bowlId) || lastEvt.bowlId || 2;
    dom.stageSpeechBubble.classList.add('mood-wasabi');
    dom.stageSpeechBubble.textContent = '呜哇！！碗底竟然是绿芥末！！好辣好冲鼻子——本鱼记小本本了！！🟢🔥😭';
  } else if (lastEvt.filling === 'chicken_leg' || chickenBowl) {
    stageMode = 'chicken_leg';
    activeBowlFocus = lastEvt.bowlId || (chickenBowl && chickenBowl.bowlId) || 2;
    dom.stageSpeechBubble.classList.add('mood-chicken');
    dom.stageSpeechBubble.textContent = data.roundOutcome === 'win_double_chicken'
      ? '连续两碗都是金黄大鸡腿！！吃饱饱大胜利！！🍗✨'
      : '哇！！碗底翻出金黄大鸡腿！！太香啦！还剩 1 碗继续挑！🍗✨';
  } else {
    stageMode = 'idle';
    activeBowlFocus = 2;
    dom.stageSpeechBubble.textContent = '三碗白饭长得一模一样，冒着热气！先挑一碗吃吃看，千万别踩中绿芥末呀……';
  }
}

function updateDynamicOverlays(nowMs) {
  const showChickenFx = stageMode === 'chicken_leg';
  const showWasabiFx = stageMode === 'wasabi';

  dom.fxStarL.classList.toggle('visible', showChickenFx);
  dom.fxStarR.classList.toggle('visible', showChickenFx);
  dom.fxTearL.classList.toggle('visible', showWasabiFx);
  dom.fxTearR.classList.toggle('visible', showWasabiFx);
  dom.fxSpicySteam.classList.toggle('visible', showWasabiFx);

  const [lU, lV] = lastProjectedEyes.left;
  const [rU, rV] = lastProjectedEyes.right;
  if (showChickenFx) {
    dom.fxStarL.style.left = `${(lU * 100).toFixed(2)}%`;
    dom.fxStarL.style.top = `${(lV * 100).toFixed(2)}%`;
    dom.fxStarR.style.left = `${(rU * 100).toFixed(2)}%`;
    dom.fxStarR.style.top = `${(rV * 100).toFixed(2)}%`;
  }
  if (showWasabiFx) {
    dom.fxTearL.style.left = `${(lU * 100).toFixed(2)}%`;
    dom.fxTearL.style.top = `${((lV + 0.024) * 100).toFixed(2)}%`;
    dom.fxTearR.style.left = `${(rU * 100).toFixed(2)}%`;
    dom.fxTearR.style.top = `${((rV + 0.024) * 100).toFixed(2)}%`;
  }

  if (stageMode === 'chewing') {
    const t = clamp((nowMs - chewLocalStartMs) / Math.max(200, chewDurationMs), 0, 1);
    dom.chewProgressFill.style.width = `${(t * 100).toFixed(1)}%`;

    // Spoon travels from chosen bowl up to Xixi's mouth
    const bowlSlot = dom.tableBowlsRow.querySelector(`[data-bowl-id="${activeBowlFocus}"] .stage-bowl-art`);
    const arenaRect = dom.xixiCharacterBox.parentElement.getBoundingClientRect();
    const charRect = dom.xixiCharacterBox.getBoundingClientRect();
    if (bowlSlot && arenaRect.width > 0 && charRect.width > 0) {
      const bRect = bowlSlot.getBoundingClientRect();
      const startX = bRect.left + bRect.width * 0.5 - arenaRect.left;
      const startY = bRect.top + bRect.height * 0.25 - arenaRect.top;
      const mouthX = charRect.left + charRect.width * lastProjectedEyes.mouth[0] - arenaRect.left;
      const mouthY = charRect.top + charRect.height * lastProjectedEyes.mouth[1] - arenaRect.top;
      const liftT = clamp((t - 0.12) / 0.45, 0, 1);
      const bob = t > 0.55 ? Math.sin(t * Math.PI * 10) * 6 : 0;
      const sx = lerp(startX, mouthX + 12, liftT);
      const sy = lerp(startY, mouthY + 8, liftT) + bob;
      dom.spoonProp.style.left = `${sx.toFixed(1)}px`;
      dom.spoonProp.style.top = `${sy.toFixed(1)}px`;
    }
  }
}

async function postJson(url, body = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function initStage() {
  const engine = new Live2DEngine(dom.canvas, { dprCap: 2.0 });
  const physics = new PetPhysicsSystem();
  const blinkCtrl = new NaturalBlinkController(7.0);
  const gazeFilterX = new OneEuroFilter(2.4, 0.05, 1.0);
  const gazeFilterY = new OneEuroFilter(2.4, 0.05, 1.0);

  const loaded = await loadManifestAndLayers(engine, ASSETS_BASE_URL);
  const { manifest, loadedLayers, aliasMap, missingTextures } = loaded;
  if (loaded.errors.length) runtimeErrors.push(...loaded.errors);

  const rigKernel = new Live2DRigKernel({ engine, manifest, loadedLayers, aliasMap });
  engine.zoom = 1.06;
  engine.panX = -0.02;
  engine.panY = -0.02;

  let simTime = 0;
  let activeState = 'idle';
  let activeMood = 'curious';
  let activeFacing = 1;
  let lockedPhase = null;
  let livePhase = 0;
  let explicitGazeX = null;
  let explicitGazeY = null;
  let explicitEyeOpen = null;
  let explicitMouthOpen = null;

  const live = {
    headX: 0, headY: 0, headZ: 0,
    bodyX: 0, bodyZ: 0,
    bodyOffsetX: 0, bodyOffsetY: 0,
    torsoScaleY: 1.0,
    eyeL: 1, eyeR: 1,
    gazeX: 0, gazeY: 0,
    browY: 0, browAng: 0, browForm: 0, browAsym: 0,
    mouthOpen: 0, mouthPout: 0, mouthSurp: 0,
    cheekPuff: 0,
    blush: 0.18, earDrop: 0, pupilScale: 1.0, smileSquint: 0,
    breath: 0.5,
    leftArmRot: 0, leftArmDx: 0, leftArmDy: 0,
    rightArmRot: 0, rightArmDx: 0, rightArmDy: 0,
    leftLegDx: 0, leftLegDy: 0,
    rightLegDx: 0, rightLegDy: 0,
  };

  function drivePoseFromStageMode(nowMs) {
    if (stageMode === 'chewing') {
      const bowlGaze = activeBowlFocus === 1 ? -0.52 : (activeBowlFocus === 3 ? 0.52 : 0.0);
      const t = clamp((nowMs - chewLocalStartMs) / Math.max(200, chewDurationMs), 0, 1);
      const chewOsc = 0.16 + 0.66 * Math.abs(Math.sin(t * Math.PI * 5));
      activeState = 'chew';
      activeMood = 'curious';
      explicitGazeX = bowlGaze;
      explicitGazeY = -0.22;
      explicitMouthOpen = chewOsc;
      explicitEyeOpen = null;
    } else if (stageMode === 'chicken_leg') {
      activeState = 'greet';
      activeMood = 'happy';
      explicitGazeX = 0.06 * Math.sin(simTime * 3.0);
      explicitGazeY = 0.04;
      explicitMouthOpen = null;
      explicitEyeOpen = null;
    } else if (stageMode === 'wasabi') {
      activeState = 'shock';
      activeMood = 'dislike';
      explicitGazeX = 0.12 * Math.sin(simTime * 16.0);
      explicitGazeY = -0.08;
      explicitMouthOpen = null;
      explicitEyeOpen = null;
    } else {
      activeState = 'idle';
      activeMood = 'curious';
      explicitGazeX = Math.sin(simTime * 0.9) * 0.18;
      explicitGazeY = -0.18;
      explicitMouthOpen = null;
      explicitEyeOpen = null;
    }
  }

  function stepSimulation(dt, snapDeterministic = false, autoDrive = true) {
    const h = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);
    simTime += h;
    if (autoDrive) drivePoseFromStageMode(performance.now());

    if (lockedPhase === null) {
      const speed = activeState === 'chew' ? 0.85 : (activeState === 'shock' ? 1.8 : (activeState === 'greet' ? 0.85 : 0.2));
      livePhase = (livePhase + h * speed) % 1.0;
    }
    const effectivePhase = lockedPhase !== null ? lockedPhase : livePhase;
    const ch = evaluateChoreography(activeState, effectivePhase, activeFacing, activeMood, {
      simTime,
      phaseLocked: lockedPhase !== null,
      gazeX: explicitGazeX,
      gazeY: explicitGazeY,
      eyeOpen: explicitEyeOpen,
      mouthOpen: explicitMouthOpen,
    });

    const blinkEnabled = activeState !== 'shock' && explicitEyeOpen === null && !snapDeterministic && lockedPhase === null;
    const blinkValue = blinkCtrl.step(h, blinkEnabled);
    const rate = snapDeterministic ? 1.0 : (1.0 - Math.exp(-h * 16.0));
    const eyeRate = snapDeterministic ? 1.0 : (1.0 - Math.exp(-h * (blinkCtrl.phase > 0 ? 44 : 22)));
    const mouthRate = snapDeterministic ? 1.0 : (explicitMouthOpen !== null ? (1.0 - Math.exp(-h * 38.0)) : rate);

    live.headX = lerp(live.headX, ch.headX, rate);
    live.headY = lerp(live.headY, ch.headY, rate);
    live.headZ = lerp(live.headZ, ch.headZ, rate);
    live.bodyX = lerp(live.bodyX, ch.bodyX, rate);
    live.bodyZ = lerp(live.bodyZ, ch.bodyZ, rate);
    live.bodyOffsetX = lerp(live.bodyOffsetX, ch.bodyOffsetX, rate);
    live.bodyOffsetY = lerp(live.bodyOffsetY, ch.bodyOffsetY, rate);
    live.torsoScaleY = lerp(live.torsoScaleY, ch.torsoScaleY, rate);

    const fgX = snapDeterministic ? ch.gazeX : gazeFilterX.filter(ch.gazeX, h);
    const fgY = snapDeterministic ? ch.gazeY : gazeFilterY.filter(ch.gazeY, h);
    live.gazeX = lerp(live.gazeX, clamp(fgX, -1, 1), rate);
    live.gazeY = lerp(live.gazeY, clamp(fgY, -1, 1), rate);

    live.eyeL = lerp(live.eyeL, clamp(ch.eyeL * blinkValue, 0, 1.12), eyeRate);
    live.eyeR = lerp(live.eyeR, clamp(ch.eyeR * blinkValue, 0, 1.12), eyeRate);
    live.browY = lerp(live.browY, ch.browY, rate);
    live.browAng = lerp(live.browAng, ch.browAng, rate);
    live.browForm = lerp(live.browForm, ch.browForm, rate);
    live.browAsym = lerp(live.browAsym, ch.browAsym, rate);
    live.mouthOpen = lerp(live.mouthOpen, ch.mouthOpen, mouthRate);
    live.mouthPout = lerp(live.mouthPout, ch.mouthPout, mouthRate);
    live.mouthSurp = lerp(live.mouthSurp, ch.mouthSurp, mouthRate);
    live.cheekPuff = lerp(live.cheekPuff, ch.cheekPuff || 0, rate);
    live.blush = lerp(live.blush, ch.blush, rate);
    live.earDrop = lerp(live.earDrop, ch.earDrop, rate);
    live.pupilScale = lerp(live.pupilScale, ch.pupilScale, rate);
    live.smileSquint = lerp(live.smileSquint, ch.smileSquint, rate);
    live.breath = ch.breath;

    for (const key of ['leftLift', 'leftBend', 'rightLift', 'rightBend']) {
      live[key] = lerp(live[key] || 0, ch[key] || 0, rate);
    }
    live.leftArmRot = lerp(live.leftArmRot, ch.leftArmRot, rate);
    live.leftArmDx = lerp(live.leftArmDx, ch.leftArmDx, rate);
    live.leftArmDy = lerp(live.leftArmDy, ch.leftArmDy, rate);
    live.rightArmRot = lerp(live.rightArmRot, ch.rightArmRot, rate);
    live.rightArmDx = lerp(live.rightArmDx, ch.rightArmDx, rate);
    live.rightArmDy = lerp(live.rightArmDy, ch.rightArmDy, rate);
    live.leftLegDx = lerp(live.leftLegDx, ch.leftLegDx, rate);
    live.leftLegDy = lerp(live.leftLegDy, ch.leftLegDy, rate);
    live.rightLegDx = lerp(live.rightLegDx, ch.rightLegDx, rate);
    live.rightLegDy = lerp(live.rightLegDy, ch.rightLegDy, rate);

    const physInput = {
      simTime,
      headX: live.headX,
      headY: live.headY,
      headZ: live.headZ,
      bodyX: live.bodyX,
      gazeX: live.gazeX,
      gazeY: live.gazeY,
      earDrop: live.earDrop,
      wind: ch.wind,
      trailBias: ch.trailBias,
      dragTarget: ch.dragTarget,
      ahogeBias: ch.ahogeBias,
      tailBias: ch.tailBias || 0,
      tailFreq: ch.tailFreq,
      tailAmp: ch.tailAmp,
      physicsStrength: 1.0,
    };
    const phys = snapDeterministic ? physics.step(0.025, physInput) : physics.step(h, physInput);
    rigKernel.renderPose(live, phys, { simTime, effWind: ch.wind });

    if (engine.lastMVP && rigKernel.anchors) {
      const kin = rigKernel.buildKinematics(live, phys, ch.wind || 0);
      const [lx, ly] = kin.transformHead(...rigKernel.anchors.eyeLCenter, 0.2);
      const [rx, ry] = kin.transformHead(...rigKernel.anchors.eyeRCenter, 0.2);
      const [mx, my] = kin.transformHead(...rigKernel.anchors.mouthCenter, 0.22);
      lastProjectedEyes = {
        left: engine.projectPoint(lx, ly, 0, engine.lastMVP),
        right: engine.projectPoint(rx, ry, 0, engine.lastMVP),
        mouth: engine.projectPoint(mx, my, 0, engine.lastMVP),
      };
    }
    updateDynamicOverlays(performance.now());
  }

  const manifestParts = (manifest.layers || []).length;
  bridgeImpl = {
    probeCapabilities() {
      const webgl2 = engine.gl instanceof WebGL2RenderingContext;
      const glError = engine.gl.getError();
      const ready = loadedLayers.length === manifestParts && missingTextures === 0;
      return {
        ok: ready && webgl2 && engine.stencilBits >= 8 && glError === 0 && runtimeErrors.length === 0,
        ready,
        webgl2,
        stencilBits: engine.stencilBits,
        alpha: true,
        renderer: engine.renderer,
        vendor: engine.vendor,
        partsLoaded: loadedLayers.length,
        manifestParts,
        missingTextures,
        dpr: engine.getDpr(),
        dprCap: engine.dprCap,
        glError,
        errors: [...runtimeErrors],
      };
    },
    setPose(opts = {}) {
      if (opts.state !== undefined) activeState = normalizeState(opts.state);
      if (opts.facing !== undefined) activeFacing = normalizeFacing(opts.facing);
      if (opts.mood !== undefined) activeMood = normalizeMood(opts.mood);
      if (opts.gazeX !== undefined) explicitGazeX = opts.gazeX === null ? null : clamp(Number(opts.gazeX) || 0, -1, 1);
      if (opts.gazeY !== undefined) explicitGazeY = opts.gazeY === null ? null : clamp(Number(opts.gazeY) || 0, -1, 1);
      if (opts.eyeOpen !== undefined) explicitEyeOpen = opts.eyeOpen === null ? null : clamp(Number(opts.eyeOpen) || 0, 0, 1.12);
      if (opts.mouthOpen !== undefined) explicitMouthOpen = opts.mouthOpen === null ? null : clamp(Number(opts.mouthOpen) || 0, 0, 1);
      if (opts.phase !== undefined && opts.phase !== null && Number.isFinite(Number(opts.phase))) {
        lockedPhase = clamp(Number(opts.phase), 0, 1);
        livePhase = lockedPhase;
      } else if (opts.phase === null) {
        lockedPhase = null;
      }
      stepSimulation(typeof opts.dt === 'number' ? opts.dt : 0.016, opts.immediate === true, false);
      return { state: activeState, phase: livePhase, facing: activeFacing, mood: activeMood, mouthOpen: live.mouthOpen };
    },
    setMouthOpen(v) {
      explicitMouthOpen = v === null || v === undefined ? null : clamp(Number(v) || 0, 0, 1);
      stepSimulation(0.016, false, false);
      return live.mouthOpen;
    },
    getContact(st, phase, facing) {
      return rigKernel.computeContact(st, phase, facing, {
        defaultState: activeState,
        defaultPhase: livePhase,
        defaultFacing: activeFacing,
        mood: activeMood,
      });
    },
    setDprCap(cap) {
      const next = engine.setDprCap(cap);
      stepSimulation(0.001, false, false);
      return next;
    },
    setCamera({ zoom, panX, panY } = {}) {
      if (typeof zoom === 'number' && Number.isFinite(zoom)) engine.zoom = zoom;
      if (typeof panX === 'number' && Number.isFinite(panX)) engine.panX = panX;
      if (typeof panY === 'number' && Number.isFinite(panY)) engine.panY = panY;
      stepSimulation(0.001, false, false);
    },
  };

  if (queuedPose) {
    bridgeImpl.setPose(queuedPose);
    queuedPose = null;
  } else {
    stepSimulation(0.016, true, true);
  }

  const caps = bridgeImpl.probeCapabilities();
  if (dom.webglCapPill) {
    dom.webglCapPill.textContent = caps.ok
      ? `✅ WebGL2 · Stencil ${caps.stencilBits}b · ${caps.partsLoaded}/${caps.manifestParts} 部件就绪`
      : `⚠️ WebGL2=${caps.webgl2} Stencil=${caps.stencilBits} Parts=${caps.partsLoaded}`;
  }
  readyResolve(caps);

  try {
    const res = await fetch('./api/rice-challenge/stage/state', { cache: 'no-store' });
    if (res.ok) applyStageSnapshot(await res.json());
  } catch {}

  // Subscribe to SSE stage stream for real-time 0ms->1500ms suspense & reveals
  let es = null;
  if (typeof EventSource !== 'undefined') {
    es = new EventSource('./api/rice-challenge/stage/stream');
    es.addEventListener('state', (evt) => {
      try {
        applyStageSnapshot(JSON.parse(evt.data));
      } catch {}
    });
  }
  setInterval(() => {
    if (!es || es.readyState === EventSource.CLOSED) {
      fetch('./api/rice-challenge/stage/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) applyStageSnapshot(d); })
        .catch(() => {});
    }
  }, 3000);

  [
    [1, dom.eatBtn1],
    [2, dom.eatBtn2],
    [3, dom.eatBtn3],
  ].forEach(([bowlId, btn]) => {
    btn?.addEventListener('click', () => postJson('./api/rice-challenge/xixi/eat', { bowlId }).catch(() => {}));
  });
  dom.newRoundBtn?.addEventListener('click', () => postJson('./api/rice-challenge/new-round', {}).catch(() => {}));

  window.addEventListener('resize', () => {
    engine.resize();
    stepSimulation(0.001, false, true);
  });

  let lastTs = performance.now();
  function frame(ts) {
    const dt = clamp((ts - lastTs) / 1000, 0.001, 0.05);
    lastTs = ts;
    stepSimulation(dt, false, true);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

initStage().catch((err) => {
  runtimeErrors.push(String((err && err.stack) || err));
  console.error(err);
});
