/**
 * 大肥鱼 Android Preload-Free WebView Thin Shell (`src/android/android-shell.js`)
 *
 * Imports the single canonical core shared with the Windows Desktop shell:
 * - `../core/engine.js` (Zero-SDK WebGL2 deformable mesh & multi-region Stencil engine)
 * - `../core/physics.js` (2nd-order spring-damper ODE physics & One-Euro filter)
 * - `../core/rig-kernel.js` (27-part mesh/blink/FK/Stencil/choreography/contact kernel)
 *
 * Preload-free standalone browser module — zero desktop bridge / Node / CDN dependencies.
 * Exposes synchronous Android bridge `window.dafeiyuLive2D`:
 *   `probeCapabilities()`, `setPose(...)`, `setMouthOpen(v)`, `getContact(...)`,
 *   `setDprCap(...)`, `setCamera(...)`, `getErrors()`, `whenReady()`.
 */
import { Live2DEngine } from './core/engine.js';
import { PetPhysicsSystem, OneEuroFilter, clamp } from './core/physics.js';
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
} from './core/rig-kernel.js';

const ASSETS_BASE_URL = './assets/parts/';

const runtimeErrors = [];
window.addEventListener('error', (e) => {
  runtimeErrors.push(String(e.message || e.error || 'Unknown error'));
});
window.addEventListener('unhandledrejection', (e) => {
  runtimeErrors.push(String(e.reason || 'Unhandled rejection'));
});

const urlParams = new URLSearchParams(window.location.search);
const isSmokeUrl = urlParams.get('smoke') === '1' || urlParams.get('smoke') === 'true';
const showSmokeHud = isSmokeUrl && (urlParams.get('hud') === '1' || urlParams.get('hud') === 'true');
const initialDprCap = parseFloat(urlParams.get('dprCap') || '2.0');

// Early bridge stub before async texture load completes
let readyResolve = null;
const readyPromise = new Promise((res) => { readyResolve = res; });
let queuedPose = null;
let bridgeImpl = null;
let renderingActive = true;
let animationReschedule = null;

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
    dprCap: Number.isFinite(initialDprCap) ? initialDprCap : 2.0,
    glError: 0,
    errors: [...runtimeErrors],
  }),
  setPose: (pose = {}) => {
    if (bridgeImpl) {
      const result = bridgeImpl.setPose(pose);
      if (animationReschedule) animationReschedule();
      return result;
    }
    queuedPose = { ...(queuedPose || {}), ...pose };
    return { queued: true };
  },
  setMouthOpen: (v) => {
    if (bridgeImpl) return bridgeImpl.setMouthOpen(v);
    const norm = v === null || v === undefined ? null : clamp(Number(v) || 0, 0, 1);
    queuedPose = { ...(queuedPose || {}), mouthOpen: norm };
    return norm;
  },
  getContact: (st, phase, facing) => {
    if (bridgeImpl) return bridgeImpl.getContact(st, phase, facing);
    const f = normalizeFacing(facing);
    const ns = normalizeState(st);
    return {
      state: ns,
      phase: clamp(Number(phase) || 0, 0, 1),
      facing: f,
      contactPhase: ns === 'tap' ? TAP_CONTACT_PHASE : (ns === 'push' ? PUSH_CONTACT_PHASE : 0.5),
      fingerX: f >= 0 ? 0.78 : 0.22,
      fingerY: 0.58,
      footX: 0.5,
      footY: 0.89,
      bounds: { left: 0.16, top: 0.10, right: 0.84, bottom: 0.90 },
    };
  },
  setDprCap: (cap) => (bridgeImpl ? bridgeImpl.setDprCap(cap) : cap),
  setCamera: (cam) => (bridgeImpl ? bridgeImpl.setCamera(cam) : null),
  getErrors: () => [...runtimeErrors],
  setRenderingActive: (active) => {
    renderingActive = !!active;
    document.documentElement.classList.toggle('render-suspended', !renderingActive);
    if (animationReschedule) animationReschedule();
    return renderingActive;
  },
  whenReady: () => readyPromise,
};

async function main() {
  const canvas = document.getElementById('gl-canvas');
  const smokeHud = document.getElementById('smoke-hud');
  const propRiceBowl = document.getElementById('prop-rice-bowl');
  const riceMoundGroup = document.getElementById('rice-mound-group');
  const riceSteamGroup = document.getElementById('rice-steam-group');
  const propSleepZzz = document.getElementById('prop-sleep-zzz');
  const propShockFx = document.getElementById('prop-shock-fx');
  const propGloomFx = document.getElementById('prop-gloom-fx');

  const engine = new Live2DEngine(canvas, { dprCap: Number.isFinite(initialDprCap) ? initialDprCap : 2.0 });
  const physics = new PetPhysicsSystem();
  const blinkCtrl = new NaturalBlinkController(7.5);
  const gazeFilterX = new OneEuroFilter(2.4, 0.05, 1.0);
  const gazeFilterY = new OneEuroFilter(2.4, 0.05, 1.0);

  const loaded = await loadManifestAndLayers(engine, ASSETS_BASE_URL);
  const { manifest, loadedLayers, aliasMap, missingTextures } = loaded;
  if (loaded.errors.length) {
    runtimeErrors.push(...loaded.errors);
  }

  const rigKernel = new Live2DRigKernel({ engine, manifest, loadedLayers, aliasMap });

  let simTime = 0;
  let activeState = 'idle';
  let activeMood = 'curious';
  let activeFacing = 1;
  let lockedPhase = null; // null = free-running RAF; number = deterministic Choreographer phase
  let livePhase = 0;
  let explicitGazeX = null;
  let explicitGazeY = null;
  let explicitEyeOpen = null;
  let explicitMouthOpen = null;
  let explicitEatProgress = null;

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
    blush: 0.16, earDrop: 0, pupilScale: 1.0, smileSquint: 0,
    breath: 0.5,
    leftArmRot: 0, leftArmDx: 0, leftArmDy: 0,
    rightArmRot: 0, rightArmDx: 0, rightArmDy: 0,
    leftLegDx: 0, leftLegDy: 0,
    rightLegDx: 0, rightLegDy: 0,
  };

  function updatePropOverlays(effectivePhase, snapDeterministic) {
    document.body.classList.toggle('snap-props', Boolean(snapDeterministic));

    const showRice = activeState === 'eat_rice';
    if (propRiceBowl) {
      propRiceBowl.classList.toggle('visible', showRice);
      if (showRice) {
        const progress = explicitEatProgress !== null
          ? clamp(explicitEatProgress, 0, 1)
          : clamp(effectivePhase, 0, 1);
        // Rice mound drops noticeably inside bowl rim as progress moves 0 -> 1
        const riceDropY = progress * 25.0;
        const riceScaleY = lerp(1.0, 0.62, progress);
        if (riceMoundGroup) {
          riceMoundGroup.setAttribute(
            'transform',
            `translate(0, ${riceDropY.toFixed(2)}) translate(70, 62) scale(1, ${riceScaleY.toFixed(3)}) translate(-70, -62)`
          );
        }
        if (riceSteamGroup) {
          const steamOpacity = lerp(0.95, 0.35, progress);
          riceSteamGroup.setAttribute('opacity', steamOpacity.toFixed(2));
        }
        // Subtle vertical cozy coupling with her breathing / chewing lift
        const liftPx = (-live.bodyOffsetY * 95).toFixed(1);
        propRiceBowl.style.marginTop = `${liftPx}px`;
      } else {
        propRiceBowl.style.marginTop = '0px';
      }
    }

    const showZzz = activeState === 'sleep';
    if (propSleepZzz) {
      propSleepZzz.classList.toggle('visible', showZzz);
      // Advance the original CSS keyframes only when the pet itself is drawn.
      // This preserves the floating effect without a separate 60 Hz compositor loop.
      if (showZzz && !snapDeterministic && renderingActive && propSleepZzz.getAnimations) {
        for (const animation of propSleepZzz.getAnimations({ subtree: true })) {
          if (animation.animationName === 'sleepZzzFloat') animation.currentTime = performance.now();
        }
      }
    }

    const showShock = activeState === 'shock';
    if (propShockFx) {
      propShockFx.classList.toggle('visible', showShock);
    }

    const showGloom = activeState === 'existential';
    if (propGloomFx) {
      propGloomFx.classList.toggle('visible', showGloom);
    }
  }

  function stepSimulation(dt, snapDeterministic = false, snapMouth = false) {
    const h = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.05);
    simTime += h;

    if (lockedPhase === null) {
      const speed =
        activeState === 'walk' ? 1.35 :
        activeState === 'drag' ? 0.95 :
        activeState === 'wake' ? 0.85 :
        activeState === 'greet' ? 0.65 :
        activeState === 'eat_rice' ? 0.22 :
        activeState === 'shock' ? 1.80 :
        activeState === 'existential' ? 0.35 :
        activeState === 'tap' ? 1.15 :
        activeState === 'push' ? 1.05 :
        activeState === 'chew' ? 0.80 :
        (1.0 / 5.2);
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

    const blinkEnabled =
      activeState !== 'sleep' &&
      activeState !== 'wake' &&
      activeState !== 'eat_rice' &&
      activeState !== 'shock' &&
      explicitEyeOpen === null &&
      !snapDeterministic &&
      lockedPhase === null;
    const blinkValue = blinkCtrl.step(h, blinkEnabled);

    const rate = snapDeterministic ? 1.0 : (1.0 - Math.exp(-h * 14.0));
    const eyeRate = snapDeterministic ? 1.0 : (1.0 - Math.exp(-h * (blinkCtrl.phase > 0 ? 44 : 20)));
    const mouthRate = (snapDeterministic || snapMouth)
      ? 1.0
      : (explicitMouthOpen !== null ? (1.0 - Math.exp(-h * 38.0)) : rate);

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

    for(const key of ['leftLift','leftBend','rightLift','rightBend'])
      live[key]=lerp(live[key]||0,ch[key]||0,rate);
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

    let phys;
    if (snapDeterministic) {
      for (let i = 0; i < 6; i++) {
        phys = physics.step(0.025, physInput);
      }
    } else {
      phys = physics.step(h, physInput);
    }

    rigKernel.renderPose(live, phys, { simTime, effWind: ch.wind });
    updatePropOverlays(effectivePhase, snapDeterministic);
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
      const prevState = activeState;
      const prevMood = activeMood;

      if (opts.state !== undefined) {
        activeState = normalizeState(opts.state);
      }
      if (opts.facing !== undefined) {
        activeFacing = normalizeFacing(opts.facing);
      }
      if (opts.mood !== undefined) {
        activeMood = normalizeMood(opts.mood);
      }
      if (opts.gazeX !== undefined) {
        explicitGazeX = opts.gazeX === null ? null : clamp(Number(opts.gazeX) || 0, -1, 1);
      }
      if (opts.gazeY !== undefined) {
        explicitGazeY = opts.gazeY === null ? null : clamp(Number(opts.gazeY) || 0, -1, 1);
      }
      if (opts.eyeOpen !== undefined) {
        explicitEyeOpen = opts.eyeOpen === null ? null : clamp(Number(opts.eyeOpen) || 0, 0, 1.12);
      }
      const mouthProvided = opts.mouthOpen !== undefined;
      if (mouthProvided) {
        explicitMouthOpen = opts.mouthOpen === null ? null : clamp(Number(opts.mouthOpen) || 0, 0, 1);
      }
      if (opts.eatProgress !== undefined) {
        explicitEatProgress = opts.eatProgress === null ? null : clamp(Number(opts.eatProgress) || 0, 0, 1);
      }

      if (prevState === 'drag' && activeState !== 'drag') {
        physics.impulseLanding();
      } else if (prevState === 'sleep' && activeState === 'wake') {
        physics.impulseWake();
      }
      if (prevMood !== activeMood) {
        physics.impulseMood(activeMood);
      }

      const hasPhase = opts.phase !== undefined && opts.phase !== null && Number.isFinite(Number(opts.phase));
      if (hasPhase) {
        lockedPhase = clamp(Number(opts.phase), 0, 1);
        livePhase = lockedPhase;
      } else if (opts.phase === null) {
        lockedPhase = null;
      }

      const stepDt = typeof opts.dt === 'number' && Number.isFinite(opts.dt) ? opts.dt : 0.016;
      const snap = hasPhase || opts.immediate === true;
      stepSimulation(stepDt, snap, mouthProvided && explicitMouthOpen !== null);

      return {
        state: activeState,
        phase: lockedPhase !== null ? lockedPhase : livePhase,
        facing: activeFacing,
        mood: activeMood,
        mouthOpen: live.mouthOpen,
        eatProgress: explicitEatProgress !== null ? explicitEatProgress : (lockedPhase !== null ? lockedPhase : livePhase),
      };
    },

    setMouthOpen(v) {
      explicitMouthOpen = v === null || v === undefined ? null : clamp(Number(v) || 0, 0, 1);
      stepSimulation(0.016, lockedPhase !== null, explicitMouthOpen !== null);
      return live.mouthOpen;
    },

    getContact(st, phase, facing) {
      return rigKernel.computeContact(st, phase, facing, {
        defaultState: activeState,
        defaultPhase: lockedPhase !== null ? lockedPhase : livePhase,
        defaultFacing: activeFacing,
        mood: activeMood,
      });
    },

    setDprCap(cap) {
      const next = engine.setDprCap(cap);
      stepSimulation(0.001, lockedPhase !== null);
      return next;
    },

    setCamera({ zoom, panX, panY } = {}) {
      if (typeof zoom === 'number' && Number.isFinite(zoom)) engine.zoom = zoom;
      if (typeof panX === 'number' && Number.isFinite(panX)) engine.panX = panX;
      if (typeof panY === 'number' && Number.isFinite(panY)) engine.panY = panY;
      stepSimulation(0.001, lockedPhase !== null);
    },
  };

  if (queuedPose) {
    bridgeImpl.setPose(queuedPose);
    queuedPose = null;
  } else {
    stepSimulation(0.016, true);
  }

  readyResolve(bridgeImpl.probeCapabilities());

  if (isSmokeUrl) {
    const caps = bridgeImpl.probeCapabilities();
    window.__DAFEIYU_SMOKE__ = {
      caps,
      tapContact: bridgeImpl.getContact('tap', TAP_CONTACT_PHASE, 1),
      pushContact: bridgeImpl.getContact('push', 0.5, 1),
    };
    if (showSmokeHud && smokeHud) {
      smokeHud.textContent = `WebGL2:${caps.webgl2 ? 'OK' : 'NO'} · Stencil:${caps.stencilBits}b · Parts:${caps.partsLoaded}/${caps.manifestParts}`;
      smokeHud.classList.add('visible');
    }
  }

  window.addEventListener('resize', () => {
    engine.resize();
    stepSimulation(0.001, lockedPhase !== null);
  });

  let lastTs = performance.now();
  let timer = null;
  let raf = null;
  function schedule() {
    if (!renderingActive || lockedPhase !== null || timer !== null || raf !== null) return;
    // Keep explicit choreography at display refresh rate; resting animations are
    // intentionally slower and do not wake the compositor every vsync.
    const delay = activeState === 'sleep' ? 125 : activeState === 'idle' ? 83 : activeState === 'watch' ? 67 : 0;
    if (delay) timer = setTimeout(() => { timer = null; raf = requestAnimationFrame(frame); }, delay);
    else raf = requestAnimationFrame(frame);
  }
  function frame(ts) {
    raf = null;
    if (!renderingActive || lockedPhase !== null) return;
    const dt = clamp((ts - lastTs) / 1000, 0.001, 0.05);
    lastTs = ts;
    stepSimulation(dt, false);
    schedule();
  }
  animationReschedule = () => {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    lastTs = performance.now();
    schedule();
  };
  schedule();
}

main().catch((err) => {
  runtimeErrors.push(String((err && err.stack) || err));
  console.error(err);
});
