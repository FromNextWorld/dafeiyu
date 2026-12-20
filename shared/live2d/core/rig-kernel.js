/**
 * Canonical 27-Part Live2D Mesh Deformation, Blink & Kinematics Kernel (`src/core/rig-kernel.js`)
 *
 * Single source of truth shared by BOTH:
 * - Windows Electron v2 Desktop Pet (`src/renderer/rig.js`)
 * - Android WebView Bundle (`src/android/android-shell.js` -> `android-webview-bundle/`)
 *
 * Zero DOM-layout / Electron / Node dependencies.
 * Contains:
 * - `LAYER_ALIASES`, manifest + PNG part loader, unified anatomical anchor extraction & `blushUV`
 * - Blink-fixed `bbox`-driven `deformEyeGroup` (zero half-blink blue slits, zero cheek brackets,
 *   seamless calm vs happy-pat squint crossfades, separated upper/lower lashes)
 * - Unified `Body -> Neck -> Head` FK + 2.5D cylindrical face warp + bilateral arm/leg articulation
 * - Ordered Stencil sclera/mouth/neck drawList builder with anime `透眉` (0.68) & `透眼` (0.28)
 * - Canonical expression & mood presets + full choreography evaluator (`sleep`, `wake`/`stretch`,
 *   `idle`/`watch`, `walk`, `tap`, `push`/`swipe_up`, `drag`, `chew`)
 * - 4-zone hit classification (`head_top`, `cheeks`, `whale_tail`, `belly`)
 * - Pure side-effect-free deformed-mesh `computeContact(state, phase, facing, opts)`
 */
import { clamp } from './physics.js';

export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function rotateAround(x, y, px, py, rad) {
  const dx = x - px;
  const dy = y - py;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [px + dx * c - dy * s, py + dx * s + dy * c];
}

// Measured exact pixel-accurate UVs in canonical `assets/parts/body.png` (1046x1111)
export const BODY_UV = {
  leftFinger: [0.0153, 0.4950],
  rightFinger: [0.9828, 0.4896],
  leftShoulder: [0.30, 0.24],
  rightShoulder: [0.70, 0.24],
  footCenter: [0.5020, 0.9842],
};

// Contact timing alignment with Android `PetService.java`
export const TAP_CONTACT_PHASE = 0.64;
export const PUSH_CONTACT_PHASE = 0.25;

// Normalize common Layer ID aliases so manifests remain cleanly interoperable
export const LAYER_ALIASES = {
  eye_L_sclera: 'eye_left_sclera',
  eye_R_sclera: 'eye_right_sclera',
  eye_L_iris: 'eye_left_iris',
  eye_R_iris: 'eye_right_iris',
  eye_L_lid: 'eye_left_lid',
  eye_R_lid: 'eye_right_lid',
  eye_L_lash: 'eye_left_lash',
  eye_R_lash: 'eye_right_lash',
  eye_L_lashes_upper: 'eye_left_lash',
  eye_R_lashes_upper: 'eye_right_lash',
  eye_L_lower_lash: 'eye_left_lower_lash',
  eye_R_lower_lash: 'eye_right_lower_lash',
  eye_L_closed: 'eye_left_closed',
  eye_R_closed: 'eye_right_closed',
  eye_L_highlight: 'eye_left_highlight',
  eye_R_highlight: 'eye_right_highlight',
  brow_L: 'brow_left',
  brow_R: 'brow_right',
  hair_bangs: 'front_hair',
  hair_back: 'back_hair',
  body_inner: 'body',
  ear_L: 'ear_left',
  ear_R: 'ear_right',
};

// Canonical procedural expression presets shared across Windows Desktop & Android
export const EXPRESSIONS = {
  idle: {
    eyeL: 1.0, eyeR: 1.0, browY: 0.0, browAng: 0.0, browForm: 0.0, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.14,
    headX: 0.0, headY: 0.0, headZ: 0.0, gazeX: 0.0, gazeY: 0.0,
    earDrop: 0.0, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.0, smileSquint: 0.0,
  },
  calm: {
    eyeL: 1.0, eyeR: 1.0, browY: 0.0, browAng: 0.0, browForm: 0.0, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.16,
    headX: 0.0, headY: 0.0, headZ: 0.0, gazeX: 0.0, gazeY: 0.0,
    earDrop: 0.0, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.0, smileSquint: 0.0,
  },
  thinking: {
    eyeL: 0.88, eyeR: 0.94, browY: -0.14, browAng: -0.28, browForm: -0.12, browAsym: 0.42,
    mouthOpen: 0.0, blush: 0.14,
    headX: 7.5, headY: 4.5, headZ: -6.5, gazeX: 0.30, gazeY: 0.16,
    earDrop: -0.18, mouthPout: 0.85, mouthSurp: 0.0, pupilScale: 0.97, smileSquint: 0.0,
  },
  working: {
    eyeL: 0.92, eyeR: 0.92, browY: -0.22, browAng: -0.35, browForm: -0.10, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.16,
    headX: 2.5, headY: -4.2, headZ: 2.0, gazeX: 0.08, gazeY: -0.24,
    earDrop: 0.12, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 0.98, smileSquint: 0.0,
  },
  waiting: {
    eyeL: 1.02, eyeR: 1.02, browY: 0.32, browAng: 0.12, browForm: 0.32, browAsym: 0.15,
    mouthOpen: 0.12, blush: 0.24,
    headX: -4.5, headY: 2.5, headZ: 9.5, gazeX: 0.0, gazeY: 0.05,
    earDrop: 0.35, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.03, smileSquint: 0.0,
  },
  completed: {
    eyeL: 1.0, eyeR: 0.0, browY: 0.36, browAng: 0.05, browForm: 0.38, browAsym: 0.0,
    mouthOpen: 0.88, blush: 0.42,
    headX: 5.0, headY: 2.0, headZ: 7.5, gazeX: -0.04, gazeY: 0.02,
    earDrop: 0.38, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.02, smileSquint: 0.3,
  },
  failed: {
    eyeL: 0.78, eyeR: 0.78, browY: 0.25, browAng: 0.72, browForm: 0.48, browAsym: 0.0,
    mouthOpen: 0.35, blush: 0.38,
    headX: -4.0, headY: -5.5, headZ: -5.5, gazeX: -0.12, gazeY: -0.18,
    earDrop: -0.55, mouthPout: 0.0, mouthSurp: 0.85, pupilScale: 0.95, smileSquint: 0.0,
  },
  pout: {
    eyeL: 0.86, eyeR: 0.86, browY: -0.52, browAng: -0.78, browForm: -0.35, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.50,
    headX: 6.0, headY: -2.0, headZ: -6.0, gazeX: -0.26, gazeY: 0.04,
    earDrop: -0.42, mouthPout: 1.0, mouthSurp: 0.0, pupilScale: 0.98, smileSquint: 0.0,
  },
  sleepy: {
    eyeL: 0.0, eyeR: 0.0, browY: -0.18, browAng: 0.30, browForm: 0.22, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.32,
    headX: -1.5, headY: -5.0, headZ: 8.0, gazeX: 0.0, gazeY: -0.08,
    earDrop: -0.52, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.0, smileSquint: 0.2,
  },
  curled_sleep: {
    eyeL: 0.0, eyeR: 0.0, browY: -0.22, browAng: 0.26, browForm: 0.18, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.28,
    headX: -1.5, headY: -7.0, headZ: 7.8, gazeX: 0.0, gazeY: -0.15,
    earDrop: -0.58, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.0, smileSquint: 0.05,
  },
  curious: {
    eyeL: 0.96, eyeR: 1.0, browY: 0.14, browAng: -0.10, browForm: 0.16, browAsym: 0.36,
    mouthOpen: 0.06, blush: 0.18,
    headX: 5.5, headY: 3.0, headZ: -6.2, gazeX: 0.24, gazeY: 0.10,
    earDrop: 0.18, mouthPout: 0.22, mouthSurp: 0.0, pupilScale: 1.02, smileSquint: 0.0,
  },
  happy: {
    eyeL: 1.0, eyeR: 1.0, browY: 0.32, browAng: 0.06, browForm: 0.34, browAsym: 0.0,
    mouthOpen: 0.76, blush: 0.42,
    headX: 3.5, headY: 2.4, headZ: 6.5, gazeX: 0.06, gazeY: 0.05,
    earDrop: 0.38, mouthPout: 0.0, mouthSurp: 0.0, pupilScale: 1.03, smileSquint: 0.24,
  },
  dislike: {
    eyeL: 0.86, eyeR: 0.86, browY: -0.48, browAng: -0.74, browForm: -0.32, browAsym: 0.0,
    mouthOpen: 0.0, blush: 0.46,
    headX: -6.0, headY: -2.0, headZ: -5.5, gazeX: -0.28, gazeY: 0.04,
    earDrop: -0.40, mouthPout: 1.0, mouthSurp: 0.0, pupilScale: 0.97, smileSquint: 0.0,
  },
  surprised: {
    eyeL: 1.08, eyeR: 1.08, browY: 0.44, browAng: 0.14, browForm: 0.36, browAsym: 0.0,
    mouthOpen: 0.72, blush: 0.44,
    headX: -4.0, headY: 3.0, headZ: -5.5, gazeX: -0.18, gazeY: 0.08,
    earDrop: 0.48, mouthPout: 0.0, mouthSurp: 1.0, pupilScale: 0.92, smileSquint: 0.0,
  },
  shocked: {
    eyeL: 1.12, eyeR: 1.12, browY: 0.50, browAng: 0.24, browForm: 0.48, browAsym: 0.0,
    mouthOpen: 0.48, blush: 0.22,
    headX: 0.0, headY: 2.8, headZ: -1.8, gazeX: 0.0, gazeY: 0.04,
    earDrop: 0.54, mouthPout: 0.0, mouthSurp: 1.0, pupilScale: 0.78, smileSquint: 0.0,
  },
  existential: {
    eyeL: 0.74, eyeR: 0.74, browY: 0.22, browAng: 0.84, browForm: 0.42, browAsym: 0.18,
    mouthOpen: 0.0, blush: 0.30,
    headX: -3.2, headY: -7.2, headZ: -6.4, gazeX: -0.14, gazeY: -0.32,
    earDrop: -0.70, mouthPout: 0.72, mouthSurp: 0.0, pupilScale: 0.94, smileSquint: 0.0,
  },
};

// Mood presets aligned with 18793 DSH `mood` (`HAPPY`, `CURIOUS`, `DISLIKE`, `SLEEPY`) + extended aliases
export const MOOD_PRESETS = {
  calm: EXPRESSIONS.calm,
  curious: EXPRESSIONS.curious,
  happy: EXPRESSIONS.happy,
  dislike: EXPRESSIONS.dislike,
  sleepy: {
    eyeL: 0.42, eyeR: 0.42, browY: -0.16, browAng: 0.28, browForm: 0.20, browAsym: 0.0,
    mouthOpen: 0.0, mouthPout: 0.0, mouthSurp: 0.0, blush: 0.30,
    headX: -1.5, headY: -4.6, headZ: 6.5, gazeX: 0.0, gazeY: -0.12,
    earDrop: -0.48, pupilScale: 1.0, smileSquint: 0.12,
  },
  surprised: {
    eyeL: 1.08, eyeR: 1.08, browY: 0.44, browAng: 0.18, browForm: 0.46, browAsym: 0.0,
    mouthOpen: 0.45, mouthPout: 0.0, mouthSurp: 0.92, blush: 0.32,
    headX: 0.0, headY: 3.8, headZ: -2.0, gazeX: 0.0, gazeY: 0.06,
    earDrop: 0.45, pupilScale: 0.93, smileSquint: 0.0,
  },
  shocked: EXPRESSIONS.shocked,
  existential: EXPRESSIONS.existential,
};

export function normalizeState(raw) {
  const s = String(raw ?? 'idle').trim().toLowerCase();
  if (['scratch', 'giggle', 'peek'].includes(s)) return s;
  if (s === 'sleep' || s === 'curled_sleep') return 'sleep';
  if (s === 'wake' || s === 'stretch' || s === 'wake_stretch') return 'wake';
  if (s === 'greet' || s === 'intro' || s === 'wave' || s === 'hello') return 'greet';
  if (s === 'eat_rice' || s === 'eat' || s === 'rice' || s === 'eating') return 'eat_rice';
  if (s === 'shock' || s === 'shocked' || s === 'petrified' || s === 'stunned') return 'shock';
  if (s === 'existential' || s === 'gloom' || s === 'despair' || s === 'doubt_life') return 'existential';
  if (s === 'watch' || s === 'watch_idle') return 'watch';
  if (s === 'walk' || s === 'walk_side') return 'walk';
  if (s === 'tap' || s === 'tap_icon') return 'tap';
  if (s === 'push' || s === 'swipe' || s === 'swipe_up') return 'push';
  if (s === 'drag') return 'drag';
  if (s === 'chew' || s === 'feed') return 'chew';
  return 'idle';
}

export function normalizeFacing(raw) {
  if (raw === false || raw === -1) return -1;
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'left' || s === 'l' || s === '-1' || s === 'false') return -1;
    return 1;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 0 ? -1 : 1;
  }
  return 1;
}

export function normalizeMood(raw) {
  const m = String(raw ?? 'curious').trim().toLowerCase();
  if (m === 'happy' || m === 'excited' || m === 'completed' || m === 'joy') return 'happy';
  if (m === 'curious' || m === 'thinking' || m === 'working' || m === 'waiting') return 'curious';
  if (m === 'dislike' || m === 'pout' || m === 'tsundere' || m === 'annoyed') return 'dislike';
  if (m === 'sleepy' || m === 'tired' || m === 'drowsy') return 'sleepy';
  if (m === 'shocked' || m === 'shock' || m === 'petrified' || m === 'stunned') return 'shocked';
  if (m === 'existential' || m === 'gloom' || m === 'despair' || m === 'doubt_life') return 'existential';
  if (m === 'surprised' || m === 'failed' || m === 'alert') return 'surprised';
  if (m === 'calm' || m === 'idle' || m === 'neutral') return 'calm';
  return 'curious';
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image: ' + url));
    img.src = url;
  });
}

export async function loadManifestAndLayers(engine, baseUrl, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const loadImageFn = opts.loadImageFn || loadImage;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  const manifestRes = await fetchFn(`${normalizedBase}rig_manifest.json`);
  if (!manifestRes.ok) {
    throw new Error('Failed to load rig_manifest.json: HTTP ' + manifestRes.status);
  }
  const manifest = await manifestRes.json();

  if (manifest.camera) {
    if (typeof manifest.camera.zoom === 'number') engine.zoom = manifest.camera.zoom;
    if (typeof manifest.camera.panX === 'number') engine.panX = manifest.camera.panX;
    if (typeof manifest.camera.panY === 'number') engine.panY = manifest.camera.panY;
  }

  let missingTextures = 0;
  const loadedLayers = [];
  const aliasMap = new Map();
  const errors = [];

  for (const rawDef of manifest.layers || []) {
    const canonId = LAYER_ALIASES[rawDef.id] || rawDef.id;
    const def = { ...rawDef, id: canonId, origId: rawDef.id };
    try {
      const img = await loadImageFn(normalizedBase + def.file);
      const layer = engine.addLayer(
        {
          ...def,
          canvasW: manifest.canvasW,
          canvasH: manifest.canvasH,
        },
        img
      );
      loadedLayers.push({ def, layer });
      aliasMap.set(rawDef.id, layer);
      aliasMap.set(canonId, layer);
    } catch (err) {
      missingTextures++;
      errors.push(err && err.message ? err.message : String(err));
    }
  }

  const getLayer = (id) => engine.layerMap.get(id) || aliasMap.get(id) || null;
  return { manifest, loadedLayers, aliasMap, missingTextures, errors, getLayer };
}

export function extractRigAnchors(manifest, getLayer) {
  const aspect = manifest.canvasW / manifest.canvasH;
  const toModelX = (u) => (u * 2.0 - 1.0) * aspect;
  const toModelY = (v) => 1.0 - v * 2.0;

  const A = manifest.anchors || {};
  const ptOr = (key, defU, defV) => {
    const p = A[key];
    return p ? [toModelX(p[0]), toModelY(p[1])] : [toModelX(defU), toModelY(defV)];
  };

  const neckPivot = ptOr('neck', 0.52, 0.48);
  const headCenter = ptOr('headCenter', 0.52, 0.36);
  const eyeLCenter = ptOr('eyeL', 0.44, 0.40);
  const eyeRCenter = ptOr('eyeR', 0.60, 0.40);
  const browLCenter = A.browL ? [toModelX(A.browL[0]), toModelY(A.browL[1])] : [eyeLCenter[0], eyeLCenter[1] + 0.052];
  const browRCenter = A.browR ? [toModelX(A.browR[0]), toModelY(A.browR[1])] : [eyeRCenter[0], eyeRCenter[1] + 0.052];
  const eyeLLashDrop = A.eyeLLashDrop || 0.014;
  const eyeRLashDrop = A.eyeRLashDrop || 0.016;
  const mouthCenter = ptOr('mouth', 0.52, 0.45);
  const earLPivot = ptOr('earL', 0.33, 0.37);
  const earRPivot = ptOr('earR', 0.71, 0.37);
  const ahogePivot = ptOr('ahoge', 0.53, 0.19);
  const tailPivot = ptOr('tailRoot', 0.49, 0.77);
  const waistPivot = ptOr('waist', 0.52, 0.66);
  const faceRadius = A.faceRadius || [0.184, 0.149];
  const faceW = faceRadius[0] * 2 * aspect;
  const faceH = faceRadius[1] * 2;

  const bodyLayerRef = getLayer ? getLayer('body') : null;
  const bodyBbox = bodyLayerRef ? bodyLayerRef.bbox : [0.225, 0.437, 0.822, 0.912];
  const bodyUVToModel = (lu, lv) => {
    const cx = bodyBbox[0] + lu * (bodyBbox[2] - bodyBbox[0]);
    const cy = bodyBbox[1] + lv * (bodyBbox[3] - bodyBbox[1]);
    return [toModelX(cx), toModelY(cy)];
  };
  const leftShoulderPt = bodyUVToModel(BODY_UV.leftShoulder[0], BODY_UV.leftShoulder[1]);
  const rightShoulderPt = bodyUVToModel(BODY_UV.rightShoulder[0], BODY_UV.rightShoulder[1]);

  const tailLayerRef = getLayer ? getLayer('whale_tail') : null;
  const tailDef = (manifest.layers || []).find((l) => l.id === 'whale_tail');
  const tailBbox = (tailLayerRef && tailLayerRef.bbox) || (tailDef && tailDef.bbox) || [0.11, 0.68, 0.53, 0.86];
  const browV = A.browL ? A.browL[1] : 0.332;
  const neckV = A.neck ? A.neck[1] : 0.483;

  return {
    raw: A,
    aspect,
    toModelX,
    toModelY,
    neckPivot,
    headCenter,
    eyeLCenter,
    eyeRCenter,
    browLCenter,
    browRCenter,
    eyeLLashDrop,
    eyeRLashDrop,
    mouthCenter,
    earLPivot,
    earRPivot,
    ahogePivot,
    tailPivot,
    waistPivot,
    faceRadius,
    faceW,
    faceH,
    bodyBbox,
    bodyUVToModel,
    leftShoulderPt,
    rightShoulderPt,
    tailBbox,
    browV,
    neckV,
  };
}

export function classifyZone(u, v, anchors) {
  const tailBbox = (anchors && anchors.tailBbox) || [0.11, 0.68, 0.53, 0.86];
  const browV = anchors && typeof anchors.browV === 'number' ? anchors.browV : 0.332;
  const neckV = anchors && typeof anchors.neckV === 'number' ? anchors.neckV : 0.483;

  // 1. Left protruding whale tail fin
  if (
    u >= tailBbox[0] - 0.04 &&
    u <= Math.min(tailBbox[2] - 0.11, 0.42) &&
    v >= tailBbox[1] - 0.04 &&
    v <= tailBbox[3] + 0.05
  ) {
    return 'whale_tail';
  }
  // 2. Head top / ahoge / maid headdress
  if (v <= browV + 0.015) {
    return 'head_top';
  }
  // 3. Cheeks / face region
  if (v <= neckV + 0.025) {
    return 'cheeks';
  }
  // 4. Belly / little whale apron
  return 'belly';
}

export function getZoneAnchorUV(zone, anchors) {
  const A = (anchors && anchors.raw) || {};
  const tailBbox = (anchors && anchors.tailBbox) || [0.11, 0.68, 0.53, 0.86];
  const map = {
    head_top: A.ahoge ? [A.ahoge[0], A.ahoge[1] + 0.05] : [0.52, 0.22],
    cheeks: A.eyeL ? [A.eyeL[0] - 0.03, A.eyeL[1] + 0.04] : [0.42, 0.44],
    whale_tail: [tailBbox[0] + 0.12, (tailBbox[1] + tailBbox[3]) * 0.5],
    belly: A.waist ? [A.waist[0], A.waist[1]] : [0.52, 0.66],
  };
  return map[zone] || [0.52, 0.5];
}

// Calm office companionship natural blink controller (8-10s interval + occasional double-blink)
export class NaturalBlinkController {
  constructor(initialCountdown = 8.4) {
    this.countdown = initialCountdown;
    this.phase = 0;
    this.value = 1.0;
    this.doubleBlinkQueued = false;
  }

  trigger() {
    this.phase = 0.001;
  }

  step(dt, enabled = true) {
    if (!enabled) {
      this.value = 1.0;
      return this.value;
    }
    this.countdown -= dt;
    if (this.countdown <= 0 && this.phase === 0) {
      this.phase = 0.001;
    }
    if (this.phase > 0) {
      this.phase += dt;
      const dur = 0.175;
      if (this.phase < dur * 0.38) {
        this.value = 1.0 - smoothstep(0, dur * 0.38, this.phase);
      } else if (this.phase < dur) {
        this.value = smoothstep(dur * 0.38, dur, this.phase);
      } else {
        this.phase = 0;
        this.value = 1.0;
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.countdown = 8.0 + Math.random() * 2.0;
        } else if (Math.random() < 0.22) {
          this.doubleBlinkQueued = true;
          this.countdown = 0.20;
        } else {
          this.countdown = 8.0 + Math.random() * 2.0;
        }
      }
    } else {
      this.value = 1.0;
    }
    return this.value;
  }
}

/**
 * Pure Deterministic Choreography Evaluator shared by Android WebView, Desktop Motions & `computeContact`.
 * Supports: `sleep`, `wake`/`stretch`, `greet`, `eat_rice`, `idle`/`watch`, `walk`, `tap`, `push`/`swipe_up`, `drag`, `chew`.
 */
export function evaluateChoreography(poseState, phase, facingSign, moodName, opts = {}) {
  const st = normalizeState(poseState);
  const p = clamp(Number.isFinite(phase) ? phase : 0, 0, 1);
  const f = facingSign >= 0 ? 1 : -1;
  const normMood = normalizeMood(moodName);
  const mood = MOOD_PRESETS[normMood] || MOOD_PRESETS.curious;
  const simT = opts.simTime ?? (p * 5.2);

  const out = {
    state: st,
    phase: p,
    facing: f,
    mood: normMood,
    headX: 0, headY: 0, headZ: 0,
    bodyX: 0, bodyZ: 0,
    bodyOffsetX: 0, bodyOffsetY: 0,
    torsoScaleY: 1.0,
    eyeL: mood.eyeL, eyeR: mood.eyeR,
    gazeX: mood.gazeX, gazeY: mood.gazeY,
    browY: mood.browY, browAng: mood.browAng, browForm: mood.browForm, browAsym: mood.browAsym,
    mouthOpen: mood.mouthOpen, mouthPout: mood.mouthPout, mouthSurp: mood.mouthSurp,
    cheekPuff: 0,
    blush: mood.blush, earDrop: mood.earDrop, pupilScale: mood.pupilScale, smileSquint: mood.smileSquint,
    breath: 0.5 + 0.5 * Math.sin((simT * 2 * Math.PI) / 5.2),
    // Active arm / bilateral arm articulation on `body` mesh
    leftArmRot: 0, leftArmDx: 0, leftArmDy: 0,
    rightArmRot: 0, rightArmDx: 0, rightArmDy: 0,
    // Alternating leg articulation on `body` mesh
    leftLegDx: 0, leftLegDy: 0,
    rightLegDx: 0, rightLegDy: 0,
    // Physics hints
    trailBias: 0,
    dragTarget: 0,
    ahogeBias: 0,
    tailBias: 0,
    tailFreq: 1.45,
    tailAmp: 0.062,
    wind: 0,
  };

  // Articulate the printed sleeves separately. Fully rigid cuff and fingers.
  function lift(side,shoulder,elbow) {
    out[side>0?'rightLift':'leftLift'] = Math.max(0,shoulder);
    out[side>0?'rightBend':'leftBend'] = elbow;
  }
  if (['scratch','giggle','peek'].includes(st)) {
    const t = opts.phaseLocked ? p : (simT % 1.8) / 1.8;
    const reach = smoothstep(0.02,0.32,t) * (1-smoothstep(0.70,0.99,t));
    const flutter = Math.sin(2*Math.PI*(t-.30)*5) * reach;
    const laugh = st === 'giggle';
    out.headZ = f*((st === 'peek' ? -14 : laugh ? 5 : -9)*reach + flutter*1.5);
    out.headX = f*((st === 'peek' ? 12 : -3)*reach);
    out.headY = (laugh?-4:3)*reach + flutter*1.8;
    out.bodyZ = f*((st === 'peek' ? -6 : 2)*reach);
    out.bodyOffsetX = f*((st === 'peek' ? .049 : -.012)*reach);
    out.bodyOffsetY = (laugh ? .018 : .005)*Math.abs(flutter);
    out.gazeX = f*(reach*.45);
    out.gazeY = (st==='peek' ? -.28 : .36)*reach;
    out.mouthOpen = laugh ? .58*reach : .16*reach;
    out.blush = (laugh ? .64 : .22)*reach;
    if (laugh) {
      out.smileSquint = reach;
      out.eyeL = out.eyeR = 1-reach;
    }
    if (st !== 'peek') {
      lift(f, reach*(laugh ? 2.17 : 1.64) + flutter*(laugh?.018:.065),
        reach*(laugh ? 1.84 : .67) + flutter*(laugh?.02:.16));
    }
    out.tailAmp = .1 + .08*reach;
  } else if (st === 'sleep') {
    const slowCycle = opts.phaseLocked ? Math.sin(p * Math.PI * 2) : Math.sin((simT * 2 * Math.PI) / 5.2);
    out.breath = 0.5 + 0.5 * slowCycle;
    out.eyeL = 0.0;
    out.eyeR = 0.0;
    out.smileSquint = 0.05;
    out.headX = -1.5 * f;
    out.headY = -7.0 + slowCycle * 1.1;
    out.headZ = 7.8 * f + slowCycle * 1.0;
    out.bodyZ = 2.6 * f;
    out.bodyOffsetY = -0.018 + slowCycle * 0.004;
    out.browY = -0.22;
    out.browAng = 0.26;
    out.browForm = 0.18;
    out.mouthOpen = 0.0;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = 0.28;
    out.earDrop = -0.58;
    out.gazeX = 0;
    out.gazeY = -0.15;
    out.tailFreq = 0.9;
    out.tailAmp = 0.032;
  } else if (st === 'wake') {
    const eyeOpenT = smoothstep(0.08, 0.62, p);
    const stretchArc = Math.sin(clamp(p, 0, 1) * Math.PI);
    const bounceSettle = Math.sin(clamp((p - 0.65) / 0.35, 0, 1) * Math.PI) * 0.012;
    out.eyeL = lerp(0.0, 1.04, eyeOpenT);
    out.eyeR = lerp(0.0, 1.04, eyeOpenT);
    out.smileSquint = 0.26 * stretchArc;
    out.headX = 2.0 * f * stretchArc;
    out.headY = lerp(-6.5, 5.5, stretchArc) - (1 - stretchArc) * 1.2;
    out.headZ = 4.2 * f * stretchArc;
    out.bodyZ = 1.6 * f * stretchArc;
    out.bodyOffsetY = 0.044 * stretchArc + bounceSettle;
    out.torsoScaleY = 1.0 + 0.055 * stretchArc;
    out.browY = lerp(-0.18, 0.36, stretchArc);
    out.browForm = lerp(0.15, 0.38, stretchArc);
    out.mouthOpen = 0.56 * stretchArc;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = 0.36;
    out.earDrop = lerp(-0.45, 0.48, smoothstep(0.10, 0.55, p));
    out.ahogeBias = 0.34 * stretchArc;
    out.leftArmRot = -0.24 * stretchArc;
    out.rightArmRot = 0.24 * stretchArc;
    out.leftArmDy = 0.030 * stretchArc;
    out.rightArmDy = 0.030 * stretchArc;
    out.leftArmDx = -0.012 * stretchArc;
    out.rightArmDx = 0.012 * stretchArc;
    out.tailFreq = 3.2;
    out.tailAmp = 0.14;
  } else if (st === 'walk') {
    const a = p * Math.PI * 2;
    const stepSin = Math.sin(a);
    const stepCos = Math.cos(a);
    const doubleBob = Math.abs(stepSin);

    out.bodyOffsetX = stepSin * 0.022 + f * 0.014;
    out.bodyOffsetY = doubleBob * 0.032 - 0.008;
    out.bodyX = f * 8.5;
    out.bodyZ = -f * (3.4 + 2.0 * stepCos);
    out.headX = f * 12.0 + stepSin * 1.6;
    out.headY = 1.2 + doubleBob * 2.2;
    out.headZ = f * (2.6 + 1.8 * stepSin);
    out.gazeX = clamp(f * 0.42, -1, 1);
    out.gazeY = 0.04;
    out.eyeL = 1.0;
    out.eyeR = 1.0;
    out.mouthOpen = 0.18;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = 0.24;
    out.earDrop = 0.16 + doubleBob * 0.12;

    out.leftLegDx = stepSin * 0.042;
    out.leftLegDy = Math.max(0, stepCos) * 0.036;
    out.rightLegDx = -stepSin * 0.042;
    out.rightLegDy = Math.max(0, -stepCos) * 0.036;

    out.leftArmRot = -stepSin * 0.24;
    out.rightArmRot = -stepSin * 0.24;
    out.leftArmDx = -stepSin * 0.026;
    out.rightArmDx = stepSin * 0.026;
    out.leftArmDy = Math.max(0, -stepSin) * 0.024;
    out.rightArmDy = Math.max(0, stepSin) * 0.024;

    out.trailBias = -f * 0.48;
    out.tailFreq = 4.6;
    out.tailAmp = 0.18;
  } else if (st === 'tap') {
    const windBack = Math.sin(clamp(p / 0.22, 0, 1) * Math.PI) * (p < 0.22 ? 1 : 0);
    let reachEnv;
    if (p <= TAP_CONTACT_PHASE) {
      reachEnv = smoothstep(0.05, TAP_CONTACT_PHASE, p);
    } else {
      reachEnv = 1.0 - smoothstep(TAP_CONTACT_PHASE + 0.05, 1.0, p);
    }
    const contactPulse = Math.exp(-Math.pow((p - TAP_CONTACT_PHASE) / 0.11, 2));

    out.bodyOffsetX = f * (0.042 * reachEnv - 0.012 * windBack);
    out.bodyOffsetY = -0.010 * reachEnv - 0.008 * contactPulse;
    out.bodyX = f * (9.5 * reachEnv - 2.5 * windBack);
    out.bodyZ = -f * (6.2 * reachEnv - 1.8 * windBack);
    out.headX = f * (12.5 * reachEnv - 2.5 * windBack);
    out.headY = -2.0 * reachEnv;
    out.headZ = -f * (3.2 * reachEnv);
    out.gazeX = clamp(f * (0.65 * reachEnv), -1, 1);
    out.gazeY = -0.14 * reachEnv;
    out.eyeL = 1.02;
    out.eyeR = 1.02;
    out.browY = 0.18 * reachEnv;
    out.browForm = 0.14 * reachEnv;
    out.mouthOpen = 0.26 * contactPulse;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = 0.26;
    out.earDrop = 0.24 * reachEnv;

    lift(f,.58 * reachEnv - .10 * contactPulse, .20 * reachEnv - .12 * contactPulse);
    out.trailBias = -f * 0.25 * reachEnv;
  } else if (st === 'push') {
    let crouch = 0;
    let stroke = 0;
    let settle = 0;
    if (p < 0.25) {
      crouch = smoothstep(0.0, 0.25, p);
    } else if (p < 0.75) {
      const s = smoothstep(0.25, 0.75, p);
      crouch = 1.0 - s;
      stroke = s;
    } else {
      const u = clamp((p - 0.75) / 0.25, 0, 1);
      settle = u;
      stroke = 1.0 - smoothstep(0.0, 1.0, u) * 0.55 + Math.sin(u * Math.PI * 1.5) * 0.09 * (1 - u);
    }

    const effortArc = Math.sin(clamp((p - 0.20) / 0.65, 0, 1) * Math.PI);
    out.bodyOffsetX = f * (0.028 * crouch + 0.036 * stroke);
    out.bodyOffsetY = -0.075 * crouch + 0.115 * stroke;
    out.torsoScaleY = 1.0 - 0.055 * crouch + 0.060 * stroke;
    out.bodyX = f * (7.5 * crouch + 10.0 * stroke);
    out.bodyZ = -f * (4.5 * crouch + 6.8 * stroke);
    out.headX = f * (9.0 * crouch + 12.0 * stroke);
    out.headY = -6.5 * crouch + 9.5 * stroke;
    out.headZ = -f * (2.6 * crouch - 2.2 * stroke);
    out.gazeX = clamp(f * (0.45 * crouch + 0.58 * stroke), -1, 1);
    out.gazeY = clamp(-0.36 * crouch + 0.58 * stroke, -1, 1);
    out.eyeL = 1.04;
    out.eyeR = 1.04;
    out.browY = -0.12 * crouch + 0.34 * stroke;
    out.browForm = 0.28 * effortArc;
    out.mouthOpen = 0.48 * effortArc;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = 0.30 + 0.12 * effortArc;
    out.earDrop = -0.22 * crouch + 0.42 * stroke;
    out.ahogeBias = -0.20 * crouch + 0.35 * stroke;

    lift(f, .054*crouch + .73*stroke, -.32*crouch + .48*stroke);
    out.trailBias = -f * (0.18 * crouch + 0.42 * stroke) * (1 - 0.35 * settle);
    out.tailFreq = 4.2;
    out.tailAmp = 0.16;
  } else if (st === 'drag') {
    const swayPhase = opts.phaseLocked ? p * Math.PI * 2 : simT * 5.2;
    const pend = Math.sin(swayPhase);
    const legLag = Math.sin(swayPhase - 0.65);

    out.bodyOffsetX = pend * 0.028;
    out.bodyOffsetY = 0.045 + Math.abs(pend) * 0.012;
    out.bodyX = pend * 4.5;
    out.bodyZ = pend * 9.5;
    out.headX = -pend * 5.5 + f * 3.0;
    out.headY = 2.8;
    out.headZ = -pend * 7.2;
    out.gazeX = clamp(-pend * 0.38, -1, 1);
    out.gazeY = 0.14;
    out.eyeL = 1.06;
    out.eyeR = 1.06;
    out.browY = 0.30;
    out.browAng = 0.36;
    out.browForm = 0.42;
    out.mouthOpen = 0.36;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.72;
    out.blush = 0.38;
    out.earDrop = 0.34;

    out.leftArmRot = -0.22 + pend * 0.08;
    out.rightArmRot = 0.22 + pend * 0.08;
    out.leftArmDy = 0.032;
    out.rightArmDy = 0.032;

    out.leftLegDx = legLag * 0.055;
    out.rightLegDx = legLag * 0.055;
    out.leftLegDy = -0.022 + Math.max(0, legLag) * 0.018;
    out.rightLegDy = -0.022 + Math.max(0, -legLag) * 0.018;

    out.dragTarget = -pend * 1.15;
    out.tailFreq = 5.4;
    out.tailAmp = 0.22;
  } else if (st === 'greet') {
    const waveCycle = opts.phaseLocked ? p * Math.PI * 2 : simT * 5.6;
    const wave = Math.sin(waveCycle);
    const bounce = Math.abs(Math.sin(waveCycle * 0.5));
    const tilt = Math.sin(waveCycle * 0.5);

    out.eyeL = 1.03;
    out.eyeR = 1.03;
    out.smileSquint = 0.26;
    out.browY = 0.34;
    out.browAng = 0.05;
    out.browForm = 0.36;
    out.browAsym = 0.0;
    out.mouthOpen = 0.38 + 0.16 * bounce;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = 0.42;
    out.earDrop = 0.42 + bounce * 0.08;
    out.pupilScale = 1.03;

    out.bodyOffsetY = 0.014 + bounce * 0.022;
    out.torsoScaleY = 1.0 + bounce * 0.022;
    out.bodyX = f * 3.8;
    out.bodyZ = -f * (2.2 + tilt * 1.4);
    out.headX = f * 5.2 + wave * 1.4;
    out.headY = 2.4 + bounce * 1.8;
    out.headZ = f * (6.2 + tilt * 2.2);
    out.gazeX = clamp(f * 0.14, -1, 1);
    out.gazeY = 0.06;

    const up = opts.phaseLocked ? smoothstep(0,.23,p)*(1-smoothstep(.78,1,p)) : 1;
    lift(f,up*(1.13+.12*wave), up*(.59+.33*wave));
    lift(-f,up*.35,up*.18);
    out.ahogeBias = 0.26 + wave * 0.14;
    out.tailFreq = 4.2;
    out.tailAmp = 0.16;
  } else if (st === 'eat_rice') {
    const chewCycle = opts.phaseLocked ? p * Math.PI * 8 : simT * 8.6;
    const chewSin = Math.sin(chewCycle);
    const chewWave = 0.5 + 0.5 * chewSin;
    const chewClose = 1.0 - chewWave;
    const happySway = Math.sin(chewCycle * 0.25);

    // Blissful curved happy closed eyes + warm blush + rhythmic chewing
    out.eyeL = 0.0;
    out.eyeR = 0.0;
    out.smileSquint = 0.88;
    out.browY = 0.24 + chewWave * 0.06;
    out.browAng = 0.14;
    out.browForm = 0.34;
    out.browAsym = 0.0;
    out.mouthOpen = 0.10 + 0.52 * Math.pow(chewWave, 1.15);
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.cheekPuff = 0.35 + 0.65 * chewClose;
    out.blush = 0.52;
    out.earDrop = 0.34 + chewWave * 0.10;
    out.pupilScale = 1.02;

    out.headX = happySway * 2.8;
    out.headY = -2.0 + chewSin * 2.0;
    out.headZ = happySway * 4.4;
    out.bodyX = happySway * 1.4;
    out.bodyZ = happySway * 1.8;
    out.bodyOffsetY = 0.006 + Math.abs(chewSin) * 0.010;
    out.torsoScaleY = 1.0 + chewWave * 0.014;
    out.gazeX = 0;
    out.gazeY = -0.25;

    // Both hands symmetrically brought inward & lifted to cradle the chest-height rice bowl
    const bowlLift = chewWave * 0.010;
    out.leftArmRot = 0.18;
    out.leftArmDx = 0.115;
    out.leftArmDy = 0.088 + bowlLift;
    out.rightArmRot = -0.18;
    out.rightArmDx = -0.115;
    out.rightArmDy = 0.088 + bowlLift;

    out.ahogeBias = 0.22 + happySway * 0.12;
    out.tailFreq = 4.8;
    out.tailAmp = 0.20;
  } else if (st === 'shock') {
    // Petrified wide-eyed shock / pupil-earthquake micro-tremor
    const shockT = opts.phaseLocked ? (p * 1.35 + 0.04) : simT;
    const tremor = Math.sin(shockT * 42);
    const tremor2 = Math.cos(shockT * 37);

    out.eyeL = 1.12;
    out.eyeR = 1.12;
    out.pupilScale = 0.78 + tremor * 0.025;
    out.smileSquint = 0.0;
    out.browY = 0.50;
    out.browAng = 0.24;
    out.browForm = 0.48;
    out.browAsym = 0.0;
    out.mouthOpen = 0.48;
    out.mouthPout = 0.0;
    out.mouthSurp = 1.0;
    out.blush = 0.22;
    out.earDrop = 0.54;

    out.headX = f * 1.6 + tremor * 1.35;
    out.headY = 2.6 + tremor2 * 0.65;
    out.headZ = -1.5 * f + tremor * 1.05;
    out.bodyX = f * 0.8 + tremor * 0.5;
    out.bodyZ = tremor * 0.6;
    out.bodyOffsetX = tremor * 0.0045;
    out.bodyOffsetY = 0.014;
    out.torsoScaleY = 1.015;
    out.gazeX = clamp(f * 0.08 + tremor * 0.03, -1, 1);
    out.gazeY = 0.04;

    // Both arms frozen slightly raised in disbelief
    out.leftArmRot = -0.28;
    out.rightArmRot = 0.28;
    out.leftArmDx = -0.012 + tremor * 0.004;
    out.rightArmDx = 0.012 + tremor * 0.004;
    out.leftArmDy = 0.062 + Math.abs(tremor) * 0.004;
    out.rightArmDy = 0.062 + Math.abs(tremor) * 0.004;

    // Hair cowlick perked up & micro-trembling; tail stiff
    out.ahogeBias = -0.34 + tremor * 0.14;
    out.tailFreq = 8.0;
    out.tailAmp = 0.022;
  } else if (st === 'existential') {
    // Existential dread / clutching cheeks/head questioning slow evolution
    const gloomCycle = opts.phaseLocked ? p * Math.PI * 2 : simT * 2.2;
    const sigh = Math.sin(gloomCycle);

    out.eyeL = 0.74;
    out.eyeR = 0.74;
    out.pupilScale = 0.94;
    out.smileSquint = 0.0;
    out.browY = 0.22;
    out.browAng = 0.84;
    out.browForm = 0.42;
    out.browAsym = 0.18;
    out.mouthOpen = 0.0;
    out.mouthPout = 0.72;
    out.mouthSurp = 0.0;
    out.blush = 0.30;
    out.earDrop = -0.72;

    out.headX = -3.2 * f + sigh * 1.4;
    out.headY = -7.6 + sigh * 1.0;
    out.headZ = -6.8 * f + sigh * 1.5;
    out.bodyX = -2.2 * f;
    out.bodyZ = -2.4 * f + sigh * 0.8;
    out.bodyOffsetY = -0.020 + sigh * 0.005;
    out.torsoScaleY = 0.975;
    out.gazeX = clamp(-0.16 * f, -1, 1);
    out.gazeY = -0.32;

    const clutch = opts.phaseLocked ? smoothstep(0,.30,p)*(1-smoothstep(.77,1,p)) : 1;
    for(const side of [-1,1]) lift(side,clutch*(.18+.03*sigh),clutch*(-.91+.09*sigh));
    // Drooped ahoge & listless low-drooping whale tail
    out.ahogeBias = 0.24 + sigh * 0.05;
    out.tailBias = 0.26;
    out.tailFreq = 0.85;
    out.tailAmp = 0.030;
  } else if (st === 'chew') {
    const chewPhase = opts.phaseLocked ? p * Math.PI * 6 : simT * 9.8;
    const nom = Math.abs(Math.sin(chewPhase));
    const env = opts.phaseLocked ? smoothstep(0.0, 0.12, p) * (1.0 - smoothstep(0.86, 1.0, p)) : 1.0;
    out.mouthOpen = (0.12 + 0.64 * nom) * env;
    out.mouthPout = 0.0;
    out.mouthSurp = 0.0;
    out.blush = clamp(0.18 + 0.44 * env, 0, 1);
    out.smileSquint = 0.42 * env;
    out.eyeL = 1.0 - 0.15 * env;
    out.eyeR = 1.0 - 0.15 * env;
    out.headY = Math.sin(chewPhase) * 1.8 * env;
    out.headZ = 3.2 * f * env;
    out.earDrop = 0.24 * env;
    out.tailFreq = 4.2;
    out.tailAmp = 0.16;
  } else {
    // `idle` or `watch`
    const slowT = opts.phaseLocked ? p * 5.2 : simT;
    const idleHeadX = Math.sin(slowT * 0.42) * 1.1;
    const idleHeadY = Math.sin(slowT * 0.31 + 0.9) * 0.65;
    const idleHeadZ = Math.sin(slowT * 0.37 + 0.4) * 0.75;
    const watchBias = st === 'watch' ? f * 3.8 : f * 1.6;
    const watchGazeBias = st === 'watch' ? f * 0.22 : f * 0.08;

    out.breath = 0.5 + 0.5 * Math.sin((slowT * 2 * Math.PI) / 5.2);
    out.headX = clamp(mood.headX + watchBias + idleHeadX, -20, 20);
    out.headY = clamp(mood.headY + idleHeadY, -15, 15);
    out.headZ = clamp(mood.headZ + idleHeadZ, -14, 14);
    out.bodyX = clamp(out.headX * 0.16, -12, 12);
    out.bodyZ = clamp(out.headZ * 0.18, -10, 10);
    out.gazeX = clamp(mood.gazeX + watchGazeBias, -1, 1);
    out.gazeY = clamp(mood.gazeY, -1, 1);
    if (out.mood === 'happy') {
      out.tailFreq = 3.6;
      out.tailAmp = 0.14;
    } else if (out.mood === 'sleepy') {
      out.tailFreq = 1.0;
      out.tailAmp = 0.036;
    } else if (out.mood === 'curious') {
      out.ahogeBias = Math.sin(slowT * 4.5) * 0.12;
    } else if (out.mood === 'shocked') {
      const mTrem = Math.sin(simT * 42);
      out.headX = clamp(out.headX + mTrem * 0.9, -20, 20);
      out.ahogeBias = -0.30 + mTrem * 0.10;
      out.tailFreq = 6.5;
      out.tailAmp = 0.024;
    } else if (out.mood === 'existential') {
      out.ahogeBias = 0.22;
      out.tailBias = 0.22;
      out.tailFreq = 0.85;
      out.tailAmp = 0.030;
    }
  }

  if (typeof opts.gazeX === 'number' && Number.isFinite(opts.gazeX)) {
    out.gazeX = clamp(opts.gazeX, -1, 1);
  }
  if (typeof opts.gazeY === 'number' && Number.isFinite(opts.gazeY)) {
    out.gazeY = clamp(opts.gazeY, -1, 1);
  }
  if (typeof opts.eyeOpen === 'number' && Number.isFinite(opts.eyeOpen)) {
    const eo = clamp(opts.eyeOpen, 0, 1.12);
    out.eyeL = eo;
    out.eyeR = eo;
  }
  if (typeof opts.mouthOpen === 'number' && Number.isFinite(opts.mouthOpen)) {
    out.mouthOpen = clamp(opts.mouthOpen, 0, 1);
    if (out.mouthOpen > 0.05) {
      out.mouthPout = 0.0;
    }
    if (st === 'shock') {
      out.mouthSurp = 0.0;
    }
  }

  return out;
}

const KNOWN_LAYER_IDS = new Set([
  'whale_tail', 'back_hair', 'body', 'neck_shadow', 'skirt', 'ear_left', 'ear_right',
  'maid_headdress', 'ribbon_left', 'ribbon_right', 'face_base',
  'eye_left_sclera', 'eye_left_iris', 'eye_left_highlight', 'eye_left_highlight_sub', 'eye_left_starry',
  'eye_left_lid', 'eye_left_lash', 'eye_left_lower_lash', 'eye_left_closed',
  'eye_right_sclera', 'eye_right_iris', 'eye_right_highlight', 'eye_right_highlight_sub', 'eye_right_starry',
  'eye_right_lid', 'eye_right_lash', 'eye_right_lower_lash', 'eye_right_closed',
  'brow_left', 'brow_right',
  'mouth_closed', 'mouth_pout', 'mouth_open', 'mouth_surprised', 'mouth_cavity', 'mouth_tongue', 'mouth_teeth',
  'front_hair', 'side_hair_left', 'side_hair_right', 'ahoge',
]);

// The stream view uses one rigid facial plane and a shared radial limit.
export function socketGaze(x, y, width, height, bias = 0) {
  const r = Math.hypot(x, y);
  const gain = r < 0.78 ? 1 : (0.78 + 0.22 * Math.tanh((r - 0.78) / 0.22)) / r;
  const align = 0.8 * smoothstep(0, 0.8, Math.abs(x * gain));
  return [x * gain * width * 1.5 * 0.109 + bias * align, y * gain * height * 0.081];
}

export class Live2DRigKernel {
  constructor({ engine, manifest, loadedLayers, aliasMap }) {
    this.engine = engine;
    this.manifest = manifest;
    this.loadedLayers = loadedLayers || [];
    this.aliasMap = aliasMap || new Map();
    this.getLayer = (id) => this.engine.layerMap.get(id) || this.aliasMap.get(id) || null;
    this.anchors = extractRigAnchors(manifest, this.getLayer);
  }

  classifyZone(u, v) {
    return classifyZone(u, v, this.anchors);
  }

  getZoneAnchorUV(zone) {
    return getZoneAnchorUV(zone, this.anchors);
  }

  /**
   * Unified Body -> Neck -> Head Forward Kinematics + 2.5D cylindrical face warp + Arm/Leg articulation.
   */
  buildKinematics(pose, phys, effWind = 0) {
    const {
      neckPivot,
      headCenter,
      waistPivot,
      faceW,
      faceH,
      leftShoulderPt,
      rightShoulderPt,
    } = this.anchors;

    const ax = ((pose.headX || 0) * Math.PI) / 180;
    const ay = ((pose.headY || 0) * Math.PI) / 180;
    const az = ((pose.headZ || 0) * Math.PI) / 180;
    const bxRad = ((pose.bodyX || 0) * Math.PI) / 180;
    const bzRad = ((pose.bodyZ || 0) * Math.PI) / 180;

    const sinX = Math.sin(ax);
    const sinY = Math.sin(ay);
    const breathShift = ((pose.breath ?? 0.5) - 0.5) * 0.013;
    const hopOffset = (phys ? phys.hop : 0) * 0.08;
    const dragSway = phys ? phys.dragSway : 0;
    const bodyShiftX = sinX * 0.020 + Math.sin(bxRad) * 0.075 + dragSway * 0.04 + (pose.bodyOffsetX || 0);
    const bodyShiftY = breathShift * 0.65 + hopOffset + (pose.bodyOffsetY || 0);
    const torsoScaleY = pose.torsoScaleY || 1.0;

    function evalBodyPoint(x, y) {
      const sy = waistPivot[1] + (y - waistPivot[1]) * torsoScaleY;
      let [rx, ry] = rotateAround(x, sy, waistPivot[0], waistPivot[1], bzRad * 0.72 + dragSway * 0.048);
      rx += bodyShiftX;
      ry += bodyShiftY;
      return [rx, ry];
    }

    const [liveNeckX, liveNeckY] = evalBodyPoint(neckPivot[0], neckPivot[1]);

    function applyNeckDeform(x, y, blend) {
      let lx = x - neckPivot[0];
      let ly = y - neckPivot[1];
      const b = clamp(blend, 0, 1);
      lx += sinX * 0.014 * b;
      ly += breathShift * 0.35 * b;
      const rot = az * b;
      const c = Math.cos(rot), s = Math.sin(rot);
      return [
        liveNeckX + lx * c - ly * s,
        liveNeckY + lx * s + ly * c,
      ];
    }

    function transformHead(x, y, zDepth = 0) {
      let lx = x - neckPivot[0];
      let ly = y - neckPivot[1];
      if (pose.eyeBalance) {
        const plane = zDepth < 0 ? 0.034 * zDepth : zDepth === 0.12 ? 0.069 :
          zDepth >= 0.18 && zDepth <= 0.23 ? 0.104 : 0.059 + 0.046 * zDepth;
        lx += sinX * plane;
        ly += sinY * plane * 0.69 + breathShift * 0.35;
      } else {
        lx += sinX * (0.064 * zDepth);
        ly += sinY * (0.048 * zDepth) + breathShift * 0.35;
      }
      const c = Math.cos(az), s = Math.sin(az);
      return [
        liveNeckX + lx * c - ly * s,
        liveNeckY + lx * s + ly * c,
      ];
    }

    // 2.5D cylindrical face surface warp (ZERO diagonal eye shear)
    function faceSurfaceOffset(bx, by) {
      if (pose.eyeBalance) return [bx, by];
      const nu = clamp((bx - headCenter[0]) / (faceW * 0.52), -1.2, 1.2);
      const nv = clamp((by - headCenter[1]) / (faceH * 0.52), -1.2, 1.2);
      const cosU = Math.cos(clamp(nu, -1, 1) * Math.PI * 0.5);
      const cosV = Math.cos(clamp(nv, -1, 1) * Math.PI * 0.5);
      const depth = cosU * cosV;
      const dx = sinX * (0.045 * depth + 0.011);
      const dy = sinY * (0.036 * depth + 0.008) - Math.abs(sinX) * 0.004 * (1 - cosU);
      const farCompress = 1.0 - 0.055 * sinX * nu;
      return [
        headCenter[0] + (bx - headCenter[0]) * farCompress + dx,
        by + dy,
      ];
    }

    function evalBodyVertex(bx, by, lu, lv) {
      const chestBand = Math.exp(-Math.pow((lv - 0.34) / 0.22, 2));
      const skirtWeight = smoothstep(0.45, 1.0, lv);
      let x = bx;
      let y = by;

      const chestBounce = phys ? phys.chestBounce : 0;
      const skirtSway = phys ? phys.skirtSway : 0;
      y += chestBand * (breathShift * 1.2 + chestBounce * 0.02);
      x += (lu - 0.5) * chestBand * (breathShift * 0.55);
      x += sinX * 0.014 * (1 - skirtWeight);
      x += skirtWeight * skirtWeight * (skirtSway * 0.18 + effWind * 0.022);

      // Left arm / hand articulation — strictly above skirt hem
      const leftBottomCutoff = lerp(0.47, 0.56, smoothstep(0.16, 0.05, lu));
      const leftArmMask =
        smoothstep(0.32, 0.16, lu) *
        smoothstep(0.10, 0.22, lv) *
        (1.0 - smoothstep(leftBottomCutoff - 0.04, leftBottomCutoff + 0.03, lv));
      if (leftArmMask > 0.001 && (pose.leftArmRot || pose.leftArmDx || pose.leftArmDy)) {
        const [rx, ry] = rotateAround(x, y, leftShoulderPt[0], leftShoulderPt[1], pose.leftArmRot || 0);
        x = lerp(x, rx + (pose.leftArmDx || 0), leftArmMask);
        y = lerp(y, ry + (pose.leftArmDy || 0), leftArmMask);
      }

      // Right arm / hand articulation — strictly above skirt hem
      const rightBottomCutoff = lerp(0.47, 0.56, smoothstep(0.84, 0.95, lu));
      const rightArmMask =
        smoothstep(0.68, 0.84, lu) *
        smoothstep(0.10, 0.22, lv) *
        (1.0 - smoothstep(rightBottomCutoff - 0.04, rightBottomCutoff + 0.03, lv));
      if (rightArmMask > 0.001 && (pose.rightArmRot || pose.rightArmDx || pose.rightArmDy)) {
        const [rx, ry] = rotateAround(x, y, rightShoulderPt[0], rightShoulderPt[1], pose.rightArmRot || 0);
        x = lerp(x, rx + (pose.rightArmDx || 0), rightArmMask);
        y = lerp(y, ry + (pose.rightArmDy || 0), rightArmMask);
      }

      // Alternating legs stride / dangle (lv > 0.68)
      const legMask = smoothstep(0.67, 0.80, lv);
      if (legMask > 0.001 && (pose.leftLegDx || pose.leftLegDy || pose.rightLegDx || pose.rightLegDy)) {
        const leftLegW = legMask * smoothstep(0.53, 0.45, lu);
        const rightLegW = legMask * smoothstep(0.47, 0.55, lu);
        x += leftLegW * (pose.leftLegDx || 0) + rightLegW * (pose.rightLegDx || 0);
        y += leftLegW * (pose.leftLegDy || 0) + rightLegW * (pose.rightLegDy || 0);
      }

      const [tx, ty] = evalBodyPoint(x, y);
      // Smooth 3-tier neck blend so chin never detaches from neck
      const neckBlend = 1.0 - smoothstep(0.0, 0.14, lv);
      if (neckBlend > 0.001) {
        const [nx, ny] = applyNeckDeform(x, y, neckBlend * 0.55);
        return [lerp(tx, nx, neckBlend), lerp(ty, ny, neckBlend)];
      }
      return [tx, ty];
    }

    return {
      sinX,
      sinY,
      breathShift,
      evalBodyPoint,
      evalBodyVertex,
      applyNeckDeform,
      transformHead,
      faceSurfaceOffset,
    };
  }

  /**
   * Deforms all 27 canonical parts (and any optional extended layers) in-place on GPU VBOs.
   * Returns `{ extraBodyLayers, extraHeadLayers }`.
   */
  deformAll(pose, phys, opts = {}) {
    const simTime = opts.simTime || 0;
    const effWind = opts.effWind || 0;
    const getLayer = this.getLayer;
    const {
      eyeLCenter,
      eyeRCenter,
      browLCenter,
      browRCenter,
      mouthCenter,
      earLPivot,
      earRPivot,
      ahogePivot,
      tailPivot,
    } = this.anchors;

    const kin = this.buildKinematics(pose, phys, effWind);
    const {
      sinX,
      sinY,
      evalBodyPoint,
      evalBodyVertex,
      applyNeckDeform,
      transformHead,
      faceSurfaceOffset,
    } = kin;

    // 1. Whale Tail (2-link sinuous aquatic wave)
    const tailLayer = getLayer('whale_tail');
    if (tailLayer) {
      tailLayer.deform((bx, by, lu, lv, cx, cy, out) => {
        const dist = clamp(Math.hypot(bx - tailPivot[0], by - tailPivot[1]) / 0.58, 0, 1.3);
        const angle = phys.tailBaseA * dist + phys.tailTipA * dist * dist * 0.65;
        let [tx, ty] = rotateAround(bx, by, tailPivot[0], tailPivot[1], angle);
        tx -= sinX * 0.020;
        [tx, ty] = evalBodyPoint(tx, ty);
        out[0] = tx;
        out[1] = ty;
      });
    }

    // 2. Back hair: integrate the tangent down the mesh. Rows keep their
    // original width and the centerline bends at its original segment lengths.
    const backHairLayer = getLayer('back_hair');
    if (backHairLayer) {
      const rows = backHairLayer.rows;
      const segment = 2 * (backHairLayer.bbox[3] - backHairLayer.bbox[1]) / rows;
      const offsets = new Float32Array((rows + 1) * 2);
      for (let row = 1; row <= rows; row++) {
        const depth = (row - 0.5) / rows;
        const attach = smoothstep(0.1, 0.61, depth);
        const angle = attach * lerp(phys.backS, phys.backTip, smoothstep(0.43, 1.0, depth));
        offsets[row * 2] = offsets[(row - 1) * 2] + segment * Math.sin(angle);
        offsets[row * 2 + 1] = offsets[(row - 1) * 2 + 1] + segment * (1 - Math.cos(angle));
      }
      backHairLayer.deform((bx, by, lu, lv, cx, cy, out) => {
        const offset = Math.round(lv * rows) * 2;
        const wave = Math.sin(lv * 4.2 - simTime * 2.4) * 0.007 * Math.abs(effWind) * lv;
        const x = bx + offsets[offset] + wave * 0.42;
        const y = by + offsets[offset + 1];
        const topFollow = 1.0 - 0.72 * smoothstep(0.08, 0.95, lv);
        const [hx, hy] = transformHead(x, y, -1.2 * topFollow);
        const [btx, bty] = evalBodyPoint(x - sinX * 0.04, y);
        out[0] = lerp(btx, hx, topFollow);
        out[1] = lerp(bty, hy, topFollow);
      });
    }

    // 3. Body (unified Body -> Neck smooth 3-tier bend + breathing + arm/leg + skirt inertia)
    const bodyLayer = getLayer('body');
    if (bodyLayer) {
      bodyLayer.deform((bx, by, lu, lv, cx, cy, out) => {
        const [tx, ty] = evalBodyVertex(bx, by, lu, lv);
        out[0] = tx;
        out[1] = ty;
      });
    }

    // Optional neck_shadow layer
    const neckShadow = getLayer('neck_shadow');
    if (neckShadow) {
      neckShadow.deform((bx, by, lu, lv, cx, cy, out) => {
        const [nx, ny] = applyNeckDeform(bx + sinX * 0.012, by + sinY * 0.008, 0.55);
        out[0] = nx;
        out[1] = ny;
      });
    }

    // Optional skirt layer
    const skirtLayer = getLayer('skirt');
    if (skirtLayer) {
      skirtLayer.deform((bx, by, lu, lv, cx, cy, out) => {
        const w = lv * lv;
        const x = bx + w * (phys.skirtSway * 0.28 + phys.backS * 0.12 + effWind * 0.025);
        const [tx, ty] = evalBodyPoint(x, by);
        out[0] = tx;
        out[1] = ty;
      });
    }

    // 4. Whale-Fin Ears (Left & Right)
    const earL = getLayer('ear_left');
    if (earL) {
      earL.deform((bx, by, lu, lv, cx, cy, out) => {
        const dist = clamp(Math.hypot(bx - earLPivot[0], by - earLPivot[1]) / 0.22, 0, 1.2);
        const ang = -phys.earLSpring * (0.7 + 0.5 * dist);
        let [ex, ey] = rotateAround(bx, by, earLPivot[0], earLPivot[1], ang);
        ex = earLPivot[0] + (ex - earLPivot[0]) * (1.0 + sinX * 0.20);
        const [hx, hy] = transformHead(ex, ey, -0.28);
        out[0] = hx;
        out[1] = hy;
      });
    }
    const earR = getLayer('ear_right');
    if (earR) {
      earR.deform((bx, by, lu, lv, cx, cy, out) => {
        const dist = clamp(Math.hypot(bx - earRPivot[0], by - earRPivot[1]) / 0.22, 0, 1.2);
        const ang = phys.earRSpring * (0.7 + 0.5 * dist);
        let [ex, ey] = rotateAround(bx, by, earRPivot[0], earRPivot[1], ang);
        ex = earRPivot[0] + (ex - earRPivot[0]) * (1.0 - sinX * 0.20);
        const [hx, hy] = transformHead(ex, ey, -0.28);
        out[0] = hx;
        out[1] = hy;
      });
    }

    // 5. Maid Headdress + Optional Ribbons
    const headdress = getLayer('maid_headdress');
    if (headdress) {
      headdress.deform((bx, by, lu, lv, cx, cy, out) => {
        const x = bx + phys.bangsSX * 0.07 * (1 - lv) + (phys.ribbonBase || 0) * 0.04 * lv;
        const y = by + phys.bangsSY * 0.035;
        const [hx, hy] = transformHead(x, y, 0.22);
        out[0] = hx;
        out[1] = hy;
      });
    }
    for (const rid of ['ribbon_left', 'ribbon_right']) {
      const rLayer = getLayer(rid);
      if (rLayer) {
        rLayer.deform((bx, by, lu, lv, cx, cy, out) => {
          const w1 = lv * lv;
          const w2 = lv * lv * lv;
          const x = bx + ((phys.ribbonBase || 0) * w1 + ((phys.ribbonTip || 0) - (phys.ribbonBase || 0)) * w2) * 0.35;
          const [hx, hy] = transformHead(x, by, 0.24);
          out[0] = hx;
          out[1] = hy;
        });
      }
    }

    // 6. Face Base
    const faceBase = getLayer('face_base');
    if (faceBase) {
      faceBase.deform((bx, by, lu, lv, cx, cy, out) => {
        let px = bx;
        const cheekAmt = Math.max(pose.mouthPout || 0, (pose.cheekPuff || 0) * 0.85);
        if (cheekAmt > 0.01) {
          const cheekY = Math.exp(-Math.pow((lv - 0.74) / 0.15, 2));
          px += (lu - 0.5) * 2.0 * cheekY * cheekAmt * 0.008;
        }
        const [fx, fy] = faceSurfaceOffset(px, by);
        const [hx, hy] = transformHead(fx, fy, 0.12);
        out[0] = hx;
        out[1] = hy;
      });
    }

    // 7. Eyes — Blink-fixed bbox-driven eyelid closure + Hardware Stencil sclera clipping (zero slits, zero cheek brackets)
    function deformEyeGroup(side, center, openAmt) {
      const sideSign = side === 'L' ? -1 : 1;
      const eyeScaleX = pose.eyeBalance ? 1 : 1.0 - clamp(sideSign * sinX, -0.45, 0.45) * 0.14;
      const prefix = side === 'L' ? 'eye_left' : 'eye_right';

      const sclera = getLayer(`${prefix}_sclera`);
      const iris = getLayer(`${prefix}_iris`);
      const lidSkin = getLayer(`${prefix}_lid`);
      const lashOpen = getLayer(`${prefix}_lash`);
      const lowerLash = getLayer(`${prefix}_lower_lash`);
      const eyeClosed = getLayer(`${prefix}_closed`);

      const scBbox = sclera ? sclera.bbox : [0.39, 0.37, 0.49, 0.43];
      const scX0 = scBbox[0];
      const scX1 = scBbox[2];
      const scW = Math.max(0.01, scX1 - scX0);
      const scTopY = 1.0 - scBbox[1] * 2.0;
      const scBotY = 1.0 - scBbox[3] * 2.0;
      const eyeH = Math.max(0.02, scTopY - scBotY);

      const squashY = clamp(openAmt, 0.02, 1.12);
      const closeFrac = clamp((1.0 - squashY) / 0.82, 0.0, 1.0);
      const widenLift = Math.max(0.0, squashY - 1.0) * eyeH * 0.28;
      const gazeLidShift = clamp(pose.gazeY || 0, -1, 1) * eyeH * 0.045 * smoothstep(0.25, 0.90, squashY);

      const smileAmt = clamp(pose.smileSquint || 0, 0.0, 1.0);
      const happyMix = smoothstep(0.15, 0.55, smileAmt);

      const meetBaseY = scBotY + (0.22 + 0.24 * happyMix) * eyeH;
      const liveBotBaseY = lerp(scBotY, meetBaseY, closeFrac);
      const liveTopBaseY = lerp(scTopY, meetBaseY + 0.002, closeFrac) + widenLift + gazeLidShift;
      const deltaTopBase = scTopY - liveTopBaseY;

      function evalUpperLidShift(cx) {
        const su = clamp((cx - scX0) / scW, 0.0, 1.0);
        const eyeArchW = Math.sin(su * Math.PI);
        const travelFactor = lerp(0.38, 0.78, eyeArchW);
        const neutralFlatten = (1.0 - happyMix) * closeFrac * eyeH * 0.012 * eyeArchW;
        const smileLift = happyMix * closeFrac * eyeH * 0.14 * eyeArchW;
        return -deltaTopBase * travelFactor - neutralFlatten + smileLift;
      }

      if (sclera) {
        sclera.deform((bx, by, lu, lv, cx, cy, out) => {
          const ex = center[0] + (bx - center[0]) * eyeScaleX;
          const archSin = Math.sin(lu * Math.PI);
          const smileCheekLift = smileAmt * 0.34 * eyeH * archSin * (0.25 + 0.75 * closeFrac);
          const liveBotY = liveBotBaseY + smileCheekLift;
          const liveTopY = Math.max(liveBotY + 0.002, liveTopBaseY + smileCheekLift * closeFrac * 0.45);
          const subtleArchContour = archSin * 0.0025 * (1.0 - closeFrac * 0.85) * (1.0 - lv);
          const ey = lerp(liveTopY, liveBotY, lv) + subtleArchContour;
          const [fx, fy] = faceSurfaceOffset(ex, ey);
          const [hx, hy] = transformHead(fx, fy, 0.18);
          out[0] = hx;
          out[1] = hy;
        });
      }

      const bias = iris ? 0.75 * (scX0 + scX1 - iris.bbox[0] - iris.bbox[2]) : 0;
      const [offsetX, offsetY] = pose.eyeBalance
        ? socketGaze(pose.gazeX || 0, pose.gazeY || 0, scW, eyeH, bias)
        : [(pose.gazeX || 0) * 0.0102, (pose.gazeY || 0) * 0.0070];
      if (iris) {
        const gx = offsetX;
        const gy = offsetY;
        const pScale = pose.pupilScale || 1.0;
        iris.deform((bx, by, lu, lv, cx, cy, out) => {
          const ex = center[0] + (bx - center[0]) * eyeScaleX * pScale + gx;
          let ey = center[1] + (by - center[1]) * pScale + gy;
          if (squashY < 0.95) ey -= (0.95 - squashY) * 0.0032;
          const [fx, fy] = faceSurfaceOffset(ex, ey);
          const [hx, hy] = transformHead(fx, fy, 0.19);
          out[0] = hx;
          out[1] = hy;
        });
      }

      // Optional iris highlight / starry overlays with micro jelly spring
      for (const hSuffix of ['highlight', 'highlight_sub', 'starry']) {
        const hl = getLayer(`${prefix}_${hSuffix}`);
        if (hl) {
          const gx = offsetX + (phys.eyeJellyX || 0) * (pose.eyeBalance ? 0.0024 : 0.0032);
          const gy = offsetY + (phys.eyeJellyY || 0) * (pose.eyeBalance ? 0.0020 : 0.0028);
          hl.deform((bx, by, lu, lv, cx, cy, out) => {
            const ex = center[0] + (bx - center[0]) * eyeScaleX + gx;
            const ey = by + gy;
            const [fx, fy] = faceSurfaceOffset(ex, ey);
            const [hx, hy] = transformHead(fx, fy, 0.195);
            out[0] = hx;
            out[1] = hy;
          });
        }
      }

      if (lidSkin) {
        lidSkin.deform((bx, by, lu, lv, cx, cy, out) => {
          const ex = center[0] + (bx - center[0]) * eyeScaleX;
          const ey = by + evalUpperLidShift(cx);
          const [fx, fy] = faceSurfaceOffset(ex, ey);
          const [hx, hy] = transformHead(fx, fy, 0.20);
          out[0] = hx;
          out[1] = hy;
        });
      }

      if (lashOpen) {
        lashOpen.deform((bx, by, lu, lv, cx, cy, out) => {
          const ex = center[0] + (bx - center[0]) * eyeScaleX;
          const ey = by + evalUpperLidShift(cx);
          const [fx, fy] = faceSurfaceOffset(ex, ey);
          const [hx, hy] = transformHead(fx, fy, 0.21);
          out[0] = hx;
          out[1] = hy;
        });
      }

      if (lowerLash) {
        lowerLash.deform((bx, by, lu, lv, cx, cy, out) => {
          const ex = center[0] + (bx - center[0]) * eyeScaleX;
          const su = clamp((cx - scX0) / scW, 0.0, 1.0);
          const archSin = Math.sin(su * Math.PI);
          const smileCheekLift = smileAmt * 0.34 * eyeH * archSin * (0.25 + 0.75 * closeFrac);
          const botRise = (liveBotBaseY - scBotY) + smileCheekLift;
          const ey = by + botRise;
          const [fx, fy] = faceSurfaceOffset(ex, ey);
          const [hx, hy] = transformHead(fx, fy, 0.205);
          out[0] = hx;
          out[1] = hy;
        });
      }

      if (eyeClosed) {
        const neutralClosedMix = 1.0 - smoothstep(0.18, 0.45, smileAmt);
        const shutSettle = (1.0 - clamp(openAmt / 0.16, 0.0, 1.0)) * 0.0014;
        eyeClosed.deform((bx, by, lu, lv, cx, cy, out) => {
          const ex = center[0] + (bx - center[0]) * eyeScaleX;
          const su = clamp((cx - scX0) / scW, 0.0, 1.0);
          const eyeArchW = Math.sin(su * Math.PI);
          const neutralDrop = neutralClosedMix * eyeH * lerp(0.14, 0.27, eyeArchW);
          const archSmile = (1.0 - neutralClosedMix) * smileAmt * Math.sin(lu * Math.PI) * 0.0036;
          const ey = by - neutralDrop - shutSettle + archSmile;
          const [fx, fy] = faceSurfaceOffset(ex, ey);
          const [hx, hy] = transformHead(fx, fy, 0.21);
          out[0] = hx;
          out[1] = hy;
        });
      }
    }

    deformEyeGroup('L', eyeLCenter, pose.eyeL ?? 1.0);
    deformEyeGroup('R', eyeRCenter, pose.eyeR ?? 1.0);

    // 8. 3-Parameter Organic Cubic Bézier Eyebrows
    for (const [id, sign] of [['brow_left', -1], ['brow_right', 1]]) {
      const browLayer = getLayer(id);
      if (!browLayer) continue;
      const bCenter = sign < 0 ? browLCenter : browRCenter;
      const cx0 = bCenter[0];
      const cy0 = bCenter[1];
      const myEye = sign < 0 ? (pose.eyeL ?? 1.0) : (pose.eyeR ?? 1.0);
      const browScaleX = pose.eyeBalance ? 1 : 1.0 - clamp(sign * sinX, -0.45, 0.45) * 0.14;
      const asymShift = (pose.browAsym || 0) * (sign < 0 ? -0.0042 : 0.0062);
      const asymTilt = (pose.browAsym || 0) * (sign < 0 ? -0.06 : 0.052);
      const blinkFollow = -(1.0 - clamp(myEye, 0.0, 1.0)) * 0.0034;

      const yOff = (pose.browY || 0) * 0.011 + asymShift + blinkFollow;
      const ang = -sign * (pose.browAng || 0) * 0.15 + asymTilt;
      const formAmp = (pose.browForm || 0) * 0.0068 + (pose.browAsym || 0) * (sign < 0 ? -0.0016 : 0.0022);

      browLayer.deform((bx, by, lu, lv, cx, cy, out) => {
        const u = lu;
        const bezArch = 3 * (1 - u) * (1 - u) * u * 0.65 + 3 * (1 - u) * u * u * 0.65;
        const sx = cx0 + (bx - cx0) * browScaleX;
        const sy = by + yOff + bezArch * formAmp * 1.45;
        const [px, py] = rotateAround(sx, sy, cx0, cy0 + yOff, ang);
        const [fx, fy] = faceSurfaceOffset(px, py);
        const [hx, hy] = transformHead(fx, fy, 0.22);
        out[0] = hx;
        out[1] = hy;
      });
    }

    // 9. Mouths (4 states + optional stencil-clipped cavity/tongue/teeth)
    for (const mid of ['mouth_closed', 'mouth_pout']) {
      const ml = getLayer(mid);
      if (ml) {
        ml.deform((bx, by, lu, lv, cx, cy, out) => {
          const [fx, fy] = faceSurfaceOffset(bx, by);
          const [hx, hy] = transformHead(fx, fy, 0.22);
          out[0] = hx;
          out[1] = hy;
        });
      }
    }
    const mouthOpenVal = pose.mouthOpen || 0;
    const mouthOpen = getLayer('mouth_open');
    if (mouthOpen) {
      const mScaleY = 0.28 + mouthOpenVal * 0.78;
      const mScaleX = 0.86 + mouthOpenVal * 0.18;
      mouthOpen.deform((bx, by, lu, lv, cx, cy, out) => {
        const mx = mouthCenter[0] + (bx - mouthCenter[0]) * mScaleX;
        const my = mouthCenter[1] + (by - mouthCenter[1]) * mScaleY;
        const [fx, fy] = faceSurfaceOffset(mx, my);
        const [hx, hy] = transformHead(fx, fy, 0.23);
        out[0] = hx;
        out[1] = hy;
      });
    }
    const mouthSurp = getLayer('mouth_surprised');
    if (mouthSurp) {
      const sScale = 0.72 + mouthOpenVal * 0.32;
      mouthSurp.deform((bx, by, lu, lv, cx, cy, out) => {
        const mx = mouthCenter[0] + (bx - mouthCenter[0]) * sScale;
        const my = mouthCenter[1] + (by - mouthCenter[1]) * sScale;
        const [fx, fy] = faceSurfaceOffset(mx, my);
        const [hx, hy] = transformHead(fx, fy, 0.23);
        out[0] = hx;
        out[1] = hy;
      });
    }
    for (const mid of ['mouth_cavity', 'mouth_tongue', 'mouth_teeth']) {
      const ml = getLayer(mid);
      if (ml) {
        const mScaleY = 0.25 + mouthOpenVal * 0.82;
        ml.deform((bx, by, lu, lv, cx, cy, out) => {
          const my = mouthCenter[1] + (by - mouthCenter[1]) * mScaleY;
          const [fx, fy] = faceSurfaceOffset(bx, my);
          const [hx, hy] = transformHead(fx, fy, 0.225);
          out[0] = hx;
          out[1] = hy;
        });
      }
    }

    // 10. Front Hair Bangs & Optional Side Locks
    const frontHair = getLayer('front_hair');
    if (frontHair) {
      frontHair.deform((bx, by, lu, lv, cx, cy, out) => {
        const isLeft = smoothstep(0.42, 0.12, lu);
        const isRight = smoothstep(0.58, 0.88, lu);
        const centerMask = clamp(1.0 - isLeft - isRight, 0, 1);

        const w = lv * lv;
        const flutter = Math.sin(lv * 6.5 - simTime * 4.0 + lu * 5.0) * 0.0045 * Math.abs(effWind) * lv;
        const dx =
          centerMask * (phys.bangsSX * 0.34 * w) +
          isLeft * (phys.sideL * 0.44 * w) +
          isRight * (phys.sideR * 0.44 * w) +
          flutter;
        const dy = phys.bangsSY * 0.16 * w;

        const zDepth = 0.54 * centerMask + 0.34 * (1 - centerMask);
        const [hx, hy] = transformHead(bx + dx, by + dy, zDepth);
        out[0] = hx;
        out[1] = hy;
      });
    }
    for (const [sid, sVal, sTip] of [
      ['side_hair_left', phys.sideL, phys.sideLTip],
      ['side_hair_right', phys.sideR, phys.sideRTip],
    ]) {
      const sl = getLayer(sid);
      if (sl) {
        sl.deform((bx, by, lu, lv, cx, cy, out) => {
          const w1 = lv * lv;
          const w2 = lv * lv * lv;
          const dx = (sVal * w1 + (sTip - sVal) * w2) * 0.42;
          const [hx, hy] = transformHead(bx + dx, by, 0.36);
          out[0] = hx;
          out[1] = hy;
        });
      }
    }

    // 11. Ahoge (bouncy cowlick)
    const ahoge = getLayer('ahoge');
    if (ahoge) {
      ahoge.deform((bx, by, lu, lv, cx, cy, out) => {
        const dist = clamp(Math.hypot(bx - ahogePivot[0], by - ahogePivot[1]) / 0.22, 0, 1.3);
        const ang = phys.ahogeAngle * (0.55 + 0.65 * dist);
        const [axp, ayp] = rotateAround(bx, by, ahogePivot[0], ahogePivot[1], ang);
        const [hx, hy] = transformHead(axp, ayp, 0.30);
        out[0] = hx;
        out[1] = hy;
      });
    }

    // Generic fallback deformation for any extra manifest parts
    const extraHeadLayers = [];
    const extraBodyLayers = [];
    for (const { layer } of this.loadedLayers) {
      if (KNOWN_LAYER_IDS.has(layer.id)) continue;
      if (layer.group === 'head' || layer.group === 'hair' || layer.group === 'face') {
        layer.deform((bx, by, lu, lv, cx, cy, out) => {
          const [hx, hy] = transformHead(bx, by, 0.25);
          out[0] = hx;
          out[1] = hy;
        });
        extraHeadLayers.push(layer.id);
      } else {
        layer.deform((bx, by, lu, lv, cx, cy, out) => {
          const [tx, ty] = evalBodyPoint(bx, by);
          out[0] = tx;
          out[1] = ty;
        });
        extraBodyLayers.push(layer.id);
      }
    }

    return { extraBodyLayers, extraHeadLayers };
  }

  /**
   * Builds canonical ordered draw list with Multi-Region Hardware Stencil masking + Anime 透眉 / 透眼.
   */
  buildDrawList(pose, extraBodyLayers = [], extraHeadLayers = []) {
    const eyeL = pose.eyeL ?? 1.0;
    const eyeR = pose.eyeR ?? 1.0;
    const eyeLOpenA = smoothstep(0.10, 0.24, eyeL);
    const eyeLClosedA = 1.0 - smoothstep(0.10, 0.24, eyeL);
    const eyeROpenA = smoothstep(0.10, 0.24, eyeR);
    const eyeRClosedA = 1.0 - smoothstep(0.10, 0.24, eyeR);

    const lidLA = eyeLOpenA * smoothstep(0.99, 0.88, eyeL);
    const lidRA = eyeROpenA * smoothstep(0.99, 0.88, eyeR);

    const openTotal = smoothstep(0.10, 0.24, pose.mouthOpen || 0);
    const closedTotal = 1.0 - openTotal;
    const poutW = smoothstep(0.15, 0.75, pose.mouthPout || 0);
    const surpW = smoothstep(0.15, 0.75, pose.mouthSurp || 0);

    const mouthClosedA = closedTotal * (1.0 - poutW);
    const mouthPoutA = closedTotal * poutW;
    const mouthOpenA = openTotal * (1.0 - surpW);
    const mouthSurpA = openTotal * surpW;

    const hasNeckShadow = !!this.getLayer('neck_shadow');

    return [
      { id: 'whale_tail', alpha: 1.0 },
      { id: 'back_hair', alpha: 1.0 },
      { id: 'body', alpha: 1.0, writeStencil: hasNeckShadow, stencilRef: 4 },
      ...(hasNeckShadow ? [{ id: 'neck_shadow', alpha: 0.72, useStencil: true, stencilRef: 4, noBorder: true, hideWire: true }] : []),
      { id: 'skirt', alpha: 1.0 },
      ...extraBodyLayers.map((id) => ({ id, alpha: 1.0 })),
      { id: 'ear_left', alpha: 1.0 },
      { id: 'ear_right', alpha: 1.0 },
      { id: 'maid_headdress', alpha: 1.0 },
      { id: 'ribbon_left', alpha: 1.0 },
      { id: 'ribbon_right', alpha: 1.0 },
      { id: 'face_base', alpha: 1.0, applyBlush: true, blushAmount: pose.blush || 0 },

      // Left Eye — Hardware WebGL2 Stencil Buffer (ref=1) clips iris & highlights strictly to sclera
      { id: 'eye_left_sclera', alpha: eyeLOpenA, writeStencil: true, stencilRef: 1, noBorder: true, hideWire: true },
      { id: 'eye_left_iris', alpha: eyeLOpenA, useStencil: true, stencilRef: 1, noBorder: true, hideWire: true },
      { id: 'eye_left_highlight', alpha: eyeLOpenA, useStencil: true, stencilRef: 1, noBorder: true, hideWire: true },
      { id: 'eye_left_highlight_sub', alpha: eyeLOpenA, useStencil: true, stencilRef: 1, noBorder: true, hideWire: true },
      { id: 'eye_left_starry', alpha: eyeLOpenA, useStencil: true, stencilRef: 1, noBorder: true, hideWire: true },
      { id: 'eye_left_lid', alpha: lidLA, noBorder: true, hideWire: true },
      { id: 'eye_left_lash', alpha: eyeLOpenA, noBorder: true, hideWire: true },
      { id: 'eye_left_lower_lash', alpha: eyeLOpenA, noBorder: true, hideWire: true },
      { id: 'eye_left_closed', alpha: eyeLClosedA, noBorder: true, hideWire: true },

      // Right Eye — Hardware WebGL2 Stencil Buffer (ref=2) clips iris & highlights strictly to sclera
      { id: 'eye_right_sclera', alpha: eyeROpenA, writeStencil: true, stencilRef: 2, noBorder: true, hideWire: true },
      { id: 'eye_right_iris', alpha: eyeROpenA, useStencil: true, stencilRef: 2, noBorder: true, hideWire: true },
      { id: 'eye_right_highlight', alpha: eyeROpenA, useStencil: true, stencilRef: 2, noBorder: true, hideWire: true },
      { id: 'eye_right_highlight_sub', alpha: eyeROpenA, useStencil: true, stencilRef: 2, noBorder: true, hideWire: true },
      { id: 'eye_right_starry', alpha: eyeROpenA, useStencil: true, stencilRef: 2, noBorder: true, hideWire: true },
      { id: 'eye_right_lid', alpha: lidRA, noBorder: true, hideWire: true },
      { id: 'eye_right_lash', alpha: eyeROpenA, noBorder: true, hideWire: true },
      { id: 'eye_right_lower_lash', alpha: eyeROpenA, noBorder: true, hideWire: true },
      { id: 'eye_right_closed', alpha: eyeRClosedA, noBorder: true, hideWire: true },

      // Mouths (4 states + optional stencil-clipped cavity/tongue/teeth ref=3)
      { id: 'mouth_cavity', alpha: mouthOpenA, writeStencil: true, stencilRef: 3, noBorder: true, hideWire: true },
      { id: 'mouth_tongue', alpha: mouthOpenA, useStencil: true, stencilRef: 3, noBorder: true, hideWire: true },
      { id: 'mouth_teeth', alpha: mouthOpenA, useStencil: true, stencilRef: 3, noBorder: true, hideWire: true },
      { id: 'mouth_closed', alpha: mouthClosedA, noBorder: true, hideWire: true },
      { id: 'mouth_pout', alpha: mouthPoutA, noBorder: true, hideWire: true },
      { id: 'mouth_open', alpha: mouthOpenA, noBorder: true, hideWire: true },
      { id: 'mouth_surprised', alpha: mouthSurpA, noBorder: true, hideWire: true },

      // Side Locks & Front Hair Bangs
      { id: 'side_hair_left', alpha: 1.0 },
      { id: 'side_hair_right', alpha: 1.0 },
      { id: 'front_hair', alpha: 1.0 },
      ...extraHeadLayers.map((id) => ({ id, alpha: 1.0 })),

      // Authentic Anime 透眼 (28% upper lashes softly readable through bangs, both open & closed)
      { id: 'eye_left_lash', alpha: eyeLOpenA * 0.28, noBorder: true, hideWire: true, zBias: 0.001 },
      { id: 'eye_left_closed', alpha: eyeLClosedA * 0.28, noBorder: true, hideWire: true, zBias: 0.001 },
      { id: 'eye_right_lash', alpha: eyeROpenA * 0.28, noBorder: true, hideWire: true, zBias: 0.001 },
      { id: 'eye_right_closed', alpha: eyeRClosedA * 0.28, noBorder: true, hideWire: true, zBias: 0.001 },

      // Authentic Anime 透眉 (68% eyebrows readable cleanly through front bangs)
      { id: 'brow_left', alpha: 0.68, noBorder: true, hideWire: true, zBias: 0.002 },
      { id: 'brow_right', alpha: 0.68, noBorder: true, hideWire: true, zBias: 0.002 },

      // Topmost signature Ahoge
      { id: 'ahoge', alpha: 1.0 },
    ];
  }

  joints(pose,kin,side) {
    const k=side>0?'right':'left';
    const [x,y]=kin.evalBodyPoint(...this.anchors[k+'ShoulderPt']);
    return [x,y,side*(pose[k+'Lift']||0),side*(pose[k+'Bend']||0)];
  }

  // Same pivots and easing as the vertex shader, including left-handed strokes.
  onSleeve(pose,kin,side,v,x,y) {
    const [sx,sy,lift,bend]=this.joints(pose,kin,side);
    if (!lift) return [x,y];
    const [ex,ey]=rotateAround(x,y,sx+side*.080,sy-.077,bend*smoothstep(.21,.34,v));
    return rotateAround(ex,ey,sx,sy,lift);
  }

  renderPose(pose, phys, opts = {}) {
    const { extraBodyLayers, extraHeadLayers } = this.deformAll(pose, phys, opts);
    const drawList = this.buildDrawList(pose, extraBodyLayers, extraHeadLayers);
    if ((pose.rightLift > .0001 || pose.leftLift > .0001) && this.engine.explodeT < .01) {
      const kin = this.buildKinematics(pose, phys, opts.effWind || 0);
      drawList.find(item => item.id === 'body').mode = 5;
      for (const side of [-1,1]) {
        drawList.push({id:'body',mode:side>0?4:6,alpha:1,hideWire:true,noBorder:true,
          sleeve:this.joints(pose,kin,side)});
      }
    }
    this.engine.render(drawList, this.manifest.blushUV);
    return drawList;
  }

  /**
   * Pure Side-Effect-Free Deformed-Mesh Contact & Bounds Projection (`getContact`).
   * Evaluates fingertip, foot, and tight silhouette bounds in normalized [0..1] viewport space.
   */
  computeContact(stateArg, phaseArg, facingArg, opts = {}) {
    const st = normalizeState(stateArg ?? opts.defaultState ?? 'idle');
    const ph = phaseArg !== undefined && Number.isFinite(Number(phaseArg))
      ? clamp(Number(phaseArg), 0, 1)
      : clamp(Number(opts.defaultPhase) || 0, 0, 1);
    const fc = facingArg !== undefined
      ? normalizeFacing(facingArg)
      : normalizeFacing(opts.defaultFacing ?? 1);
    const moodName = opts.mood || 'curious';

    const ch = evaluateChoreography(st, ph, fc, moodName, { phaseLocked: true });
    const purePhys = {
      dragSway: ch.dragTarget || 0,
      hop: 0,
      chestBounce: 0,
      skirtSway: (ch.trailBias || 0) * 0.16,
    };
    const kin = this.buildKinematics(ch, purePhys, 0);

    const canvasAspect = typeof opts.canvasAspect === 'number' && Number.isFinite(opts.canvasAspect) && opts.canvasAspect > 0
      ? opts.canvasAspect
      : null;
    if (canvasAspect === null) {
      this.engine.resize();
    }
    const mvp = this.engine.computeMVP(canvasAspect);
    const { bodyUVToModel, toModelX, toModelY } = this.anchors;

    // Active hand fingertip vertex
    const fingerUV = fc >= 0 ? BODY_UV.rightFinger : BODY_UV.leftFinger;
    const [fBaseX, fBaseY] = bodyUVToModel(fingerUV[0], fingerUV[1]);
    const [fDefX, fDefY] = this.onSleeve(ch,kin,fc,fingerUV[1],...kin.evalBodyVertex(fBaseX, fBaseY, fingerUV[0], fingerUV[1]));
    const [fingerU, fingerV] = this.engine.projectPoint(fDefX, fDefY, 0, mvp);

    // Feet bottom-center vertex
    const [ftBaseX, ftBaseY] = bodyUVToModel(BODY_UV.footCenter[0], BODY_UV.footCenter[1]);
    const [ftDefX, ftDefY] = kin.evalBodyVertex(ftBaseX, ftBaseY, BODY_UV.footCenter[0], BODY_UV.footCenter[1]);
    const [footU, footV] = this.engine.projectPoint(ftDefX, ftDefY, 0, mvp);

    // Projected tight character bounds across major silhouette layers
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    const includePoint = (mx, my) => {
      const [u, v] = this.engine.projectPoint(mx, my, 0, mvp);
      if (u < minX) minX = u;
      if (u > maxX) maxX = u;
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    };

    for (const side of [-1,1]) {
      for (const [u,v] of [[.9828,.4896],[.873,.544],[.885,.406],[.768,.249]]) {
        const lu=side>0?u:1-u;
        includePoint(...this.onSleeve(ch,kin,side,v,...kin.evalBodyVertex(...bodyUVToModel(lu,v),lu,v)));
      }
    }
    for (const lu of [0.015, 0.25, 0.5, 0.75, 0.985]) {
      for (const lv of [0.05, 0.35, 0.50, 0.75, 0.985]) {
        const [bx, by] = bodyUVToModel(lu, lv);
        const [tx, ty] = kin.evalBodyVertex(bx, by, lu, lv);
        includePoint(tx, ty);
      }
    }
    includePoint(fDefX, fDefY);
    includePoint(ftDefX, ftDefY);

    for (const id of ['ahoge', 'maid_headdress', 'ear_left', 'ear_right', 'front_hair', 'face_base', 'back_hair']) {
      const layer = this.getLayer(id);
      if (!layer) continue;
      const [x0, y0, x1, y1] = layer.bbox;
      for (const cu of [x0, (x0 + x1) * 0.5, x1]) {
        for (const cv of [y0, (y0 + y1) * 0.5, y1]) {
          const [hx, hy] = kin.transformHead(toModelX(cu), toModelY(cv), 0.15);
          includePoint(hx, hy);
        }
      }
    }

    const tailL = this.getLayer('whale_tail');
    if (tailL) {
      const [x0, y0, x1, y1] = tailL.bbox;
      for (const cu of [x0, x1]) {
        for (const cv of [y0, y1]) {
          const [tx, ty] = kin.evalBodyPoint(toModelX(cu), toModelY(cv));
          includePoint(tx, ty);
        }
      }
    }

    const contactPhase =
      st === 'tap' ? TAP_CONTACT_PHASE :
      st === 'push' ? PUSH_CONTACT_PHASE :
      0.5;

    return {
      state: st,
      phase: ph,
      facing: fc,
      contactPhase,
      fingerX: Number(clamp(fingerU, 0, 1).toFixed(4)),
      fingerY: Number(clamp(fingerV, 0, 1).toFixed(4)),
      footX: Number(clamp(footU, 0, 1).toFixed(4)),
      footY: Number(clamp(footV, 0, 1).toFixed(4)),
      bounds: {
        left: Number(clamp(minX, 0, 1).toFixed(4)),
        top: Number(clamp(minY, 0, 1).toFixed(4)),
        right: Number(clamp(maxX, 0, 1).toFixed(4)),
        bottom: Number(clamp(maxY, 0, 1).toFixed(4)),
      },
    };
  }
}
