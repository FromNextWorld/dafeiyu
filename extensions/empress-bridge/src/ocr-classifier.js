'use strict';

const crypto = require('crypto');

const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

/**
 * WinRT zh-Hans-CN OCR commonly inserts spaces between adjacent Chinese characters.
 * Collapse spaces between CJK/fullwidth punctuation while preserving spaces between ASCII words.
 */
function cleanOcrText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.trim();
  // Remove spaces between two CJK / Chinese punctuation chars
  text = text.replace(/([\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])\s+(?=[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])/g, '$1');
  // Remove spaces between CJK and digits/brackets/punctuation
  text = text.replace(/([\u4e00-\u9fff])\s+([0-9A-Za-z·—…：:，,。！？!?（）()【】《》“”"'])/g, '$1$2');
  text = text.replace(/([0-9A-Za-z·—…：:，,。！？!?（）()【】《》“”"'])\s+([\u4e00-\u9fff])/g, '$1$2');
  // Normalize repeated whitespace
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

const CHOICE_PREFIX_RE = /^(?:[①②③④⑤⑥]|[1-6][.、．\)\s]|[A-Da-d][.、．\)\s]|选项[1-6一二三四])/;
const SPEAKER_LINE_RE = /^[\u4e00-\u9fff]{1,6}[：:]/;

/**
 * Classify WinRT OCR lines into:
 * - choices: clickable choice buttons with screen coordinates
 * - subtitles: bottom-band / narrative story subtitle lines
 * - hud: top status / chapter titles / misc overlay lines
 */
function classifyOcrLines(rawLines, sourceRect) {
  const srcW = Math.max(1, (sourceRect && sourceRect.width) || 1920);
  const srcH = Math.max(1, (sourceRect && sourceRect.height) || 1080);

  const normalized = (rawLines || [])
    .map((line, idx) => {
      const text = cleanOcrText(line.rawText || line.text || '');
      if (!text) return null;
      const nx = typeof line.nx === 'number' ? line.nx : (line.relX || 0) / srcW;
      const ny = typeof line.ny === 'number' ? line.ny : (line.relY || 0) / srcH;
      const nw = typeof line.nw === 'number' ? line.nw : (line.width || 1) / srcW;
      const nh = typeof line.nh === 'number' ? line.nh : (line.height || 1) / srcH;
      return {
        index: idx,
        rawText: line.rawText || '',
        text,
        x: line.x,
        y: line.y,
        width: line.width,
        height: line.height,
        centerX: line.centerX != null ? line.centerX : Math.round(line.x + line.width / 2),
        centerY: line.centerY != null ? line.centerY : Math.round(line.y + line.height / 2),
        nx,
        ny,
        nw,
        nh,
      };
    })
    .filter(Boolean);

  // Step 1: Identify explicit HUD (very top bar) and bottom subtitle band
  const hud = [];
  const subtitles = [];
  const choiceCandidates = [];

  for (const item of normalized) {
    // Top bar (chapter title, timer, affinity badge)
    if (item.ny < 0.11 && !CHOICE_PREFIX_RE.test(item.text)) {
      hud.push(item);
      continue;
    }

    // Explicit choice prefix (1. / A. / ① / 选项) anywhere above very bottom margin
    if (CHOICE_PREFIX_RE.test(item.text) && item.ny < 0.86) {
      choiceCandidates.push({ ...item, matchReason: 'choice-prefix' });
      continue;
    }

    // Bottom subtitle zone: ny >= 0.76 (classic FMV drama subtitle bar)
    if (item.ny >= 0.76) {
      subtitles.push(item);
      continue;
    }

    // Speaker dialogue near lower screen (ny >= 0.68 and contains speaker colon)
    if (item.ny >= 0.68 && SPEAKER_LINE_RE.test(item.text)) {
      subtitles.push(item);
      continue;
    }

    // Middle-zone candidate for clickable choice button
    if (item.ny >= 0.16 && item.ny < 0.76 && item.text.length >= 2 && item.text.length <= 34) {
      choiceCandidates.push({ ...item, matchReason: 'middle-zone-button' });
    } else {
      hud.push(item);
    }
  }

  // Step 2: Filter middle-zone candidates into coherent choice clusters
  // Prefer explicit-prefix candidates; otherwise group by vertical stack (similar X) or horizontal row (similar Y)
  let choices = [];
  const prefixed = choiceCandidates.filter((c) => c.matchReason === 'choice-prefix');
  if (prefixed.length >= 2) {
    choices = prefixed;
  } else if (choiceCandidates.length >= 2) {
    // Try vertical stack grouping (common in Empress / FMV games: 2-4 buttons stacked on right or center)
    const verticalGroups = [];
    for (const cand of choiceCandidates) {
      let placed = false;
      for (const grp of verticalGroups) {
        const ref = grp[0];
        const sameLeft = Math.abs(cand.nx - ref.nx) <= 0.14;
        const sameCenter = Math.abs((cand.nx + cand.nw / 2) - (ref.nx + ref.nw / 2)) <= 0.12;
        if (sameLeft || sameCenter) {
          grp.push(cand);
          placed = true;
          break;
        }
      }
      if (!placed) verticalGroups.push([cand]);
    }
    verticalGroups.sort((a, b) => b.length - a.length);

    // Try horizontal row grouping (2-3 buttons side by side)
    const horizontalGroups = [];
    for (const cand of choiceCandidates) {
      let placed = false;
      for (const grp of horizontalGroups) {
        const ref = grp[0];
        if (Math.abs(cand.ny - ref.ny) <= 0.06) {
          grp.push(cand);
          placed = true;
          break;
        }
      }
      if (!placed) horizontalGroups.push([cand]);
    }
    horizontalGroups.sort((a, b) => b.length - a.length);

    const bestV = verticalGroups[0] || [];
    const bestH = horizontalGroups[0] || [];
    if (bestV.length >= 2 && bestV.length >= bestH.length) {
      choices = bestV;
    } else if (bestH.length >= 2) {
      choices = bestH;
    } else {
      // Fallback: if single candidate left, treat as subtitle/hud rather than spurious choice
      for (const c of choiceCandidates) {
        if (c.ny >= 0.65) subtitles.push(c);
        else hud.push(c);
      }
    }

    // Any leftover candidates not in chosen group go to subtitles or hud
    const chosenSet = new Set(choices.map((c) => c.index));
    for (const c of choiceCandidates) {
      if (!chosenSet.has(c.index)) {
        if (c.ny >= 0.65 || SPEAKER_LINE_RE.test(c.text)) subtitles.push(c);
        else hud.push(c);
      }
    }
  } else {
    for (const c of choiceCandidates) {
      if (c.matchReason === 'choice-prefix') {
        choices.push(c);
      } else if (c.ny >= 0.62) {
        subtitles.push(c);
      } else {
        hud.push(c);
      }
    }
  }

  // Sort choices top-to-bottom (then left-to-right) and assign 1-based choiceIndex
  choices.sort((a, b) => (Math.abs(a.y - b.y) > 24 ? a.y - b.y : a.x - b.x));
  const numberedChoices = choices.map((c, i) => ({
    choiceIndex: i + 1,
    text: c.text,
    rawText: c.rawText,
    bbox: { x: c.x, y: c.y, width: c.width, height: c.height },
    clickPoint: { x: c.centerX, y: c.centerY },
    normalized: { nx: c.nx, ny: c.ny, nw: c.nw, nh: c.nh },
    matchReason: c.matchReason,
  }));

  subtitles.sort((a, b) => (Math.abs(a.y - b.y) > 16 ? a.y - b.y : a.x - b.x));
  hud.sort((a, b) => (Math.abs(a.y - b.y) > 16 ? a.y - b.y : a.x - b.x));

  const subtitleText = subtitles.map((s) => s.text).join(' ');

  return {
    allLines: normalized,
    subtitles,
    subtitleText,
    choices: numberedChoices,
    hud,
    hasChoices: numberedChoices.length > 0,
  };
}

/**
 * Compute a deterministic scene fingerprint to prevent duplicate phone-brain requests
 * when the game remains on the exact same choice menu or static dialogue frame.
 */
function computeSceneFingerprint({ classified, visualHash }) {
  const h = crypto.createHash('sha256');
  if (classified.choices && classified.choices.length > 0) {
    // Choice screen fingerprint focuses on option text & layout so tiny FMV video motion
    // behind the choice buttons does not trigger duplicate brain requests.
    const choiceSig = classified.choices
      .map((c) => `${c.choiceIndex}:${c.text.replace(/\s+/g, '')}@${Math.round(c.normalized.nx * 20)},${Math.round(c.normalized.ny * 20)}`)
      .join('|');
    h.update(`choices::${choiceSig}`);
  } else {
    const subSig = (classified.subtitleText || '').replace(/\s+/g, '');
    // Coarse visual bucket + subtitle text for non-choice narrative frames
    h.update(`scene::${subSig}::${visualHash || ''}`);
  }
  return h.digest('hex').slice(0, 24);
}

module.exports = {
  CJK_RE,
  cleanOcrText,
  classifyOcrLines,
  computeSceneFingerprint,
};
