export const MOOD_THEME = {
  SURPRISED: {
    badge: '吃瓜!',
    bg: '#FFE58F',
    ink: '#1E3A64',
    accent: '#E04D2E',
    paperTop: '#FFFDF6',
    paperBot: '#FFF5DA',
    strokeMain: '#1E3A64',
    strokeSketch: '#456FA3',
    innerLine: '#DFB66E',
    icon: 'burst',
  },
  DISLIKE: {
    badge: '嫌弃',
    bg: '#FFD6D2',
    ink: '#5E1E2E',
    accent: '#D93B4E',
    paperTop: '#FFFDF8',
    paperBot: '#FFF3F0',
    strokeMain: '#283252',
    strokeSketch: '#5A4668',
    innerLine: '#DF9B9A',
    icon: 'vein',
  },
  HAPPY: {
    badge: '支招',
    bg: '#DDF6FF',
    ink: '#163D6B',
    accent: '#F59E0B',
    paperTop: '#FFFFFA',
    paperBot: '#F2FAFF',
    strokeMain: '#1B3E6E',
    strokeSketch: '#3F7EC2',
    innerLine: '#9AC5E8',
    icon: 'sparkle',
  },
  CURIOUS: {
    badge: '盯~',
    bg: '#E8F0FF',
    ink: '#1F3A6A',
    accent: '#3B6FD4',
    paperTop: '#FFFDF7',
    paperBot: '#F4F6FF',
    strokeMain: '#1D3968',
    strokeSketch: '#4B6FAE',
    innerLine: '#A6BCE0',
    icon: 'look',
  },
  SLEEPY: {
    badge: '慌张',
    bg: '#E6ECFA',
    ink: '#213B66',
    accent: '#4287E6',
    paperTop: '#FFFDF8',
    paperBot: '#F4F7FC',
    strokeMain: '#223B66',
    strokeSketch: '#4C74A8',
    innerLine: '#9EBAD9',
    icon: 'sweat',
  },
  CALM: {
    badge: '淡定',
    bg: '#E9F5EC',
    ink: '#1F4B3C',
    accent: '#3A9472',
    paperTop: '#FFFDF7',
    paperBot: '#F4FAF5',
    strokeMain: '#1E3F58',
    strokeSketch: '#4B7888',
    innerLine: '#A7CCB7',
    icon: 'wave',
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBubblePath(ctx, left, top, right, bottom, r, tailTipX, tailTipY, tailBaseHalf, jitterFn) {
  const j = (amp) => (jitterFn ? (jitterFn() - 0.5) * amp : 0);
  const tailBaseX = Math.max(left + r + tailBaseHalf + 6, Math.min(right - r - tailBaseHalf - 6, tailTipX + 8));
  const tailR = Math.min(right - r - 2, tailBaseX + tailBaseHalf);
  const tailL = Math.max(left + r + 2, tailBaseX - tailBaseHalf);

  ctx.beginPath();

  ctx.moveTo(left + r, top + j(1.1));

  ctx.quadraticCurveTo((left + right) * 0.5, top - 1.4 + j(1.6), right - r, top + j(1.1));

  ctx.quadraticCurveTo(right + j(1.2), top + j(1.2), right + j(1.0), top + r);

  ctx.quadraticCurveTo(right + 1.4 + j(1.4), (top + bottom) * 0.5, right + j(1.0), bottom - r);

  ctx.quadraticCurveTo(right + j(1.2), bottom + j(1.2), right - r, bottom + j(1.0));

  ctx.lineTo(tailR, bottom + j(0.8));

  ctx.quadraticCurveTo(tailR - 2, bottom + 10, tailTipX, tailTipY);
  ctx.quadraticCurveTo(tailL + 6, bottom + 8, tailL, bottom + j(0.8));

  ctx.lineTo(left + r, bottom + j(1.0));
  ctx.quadraticCurveTo(left + j(1.2), bottom + j(1.2), left + j(1.0), bottom - r);

  ctx.quadraticCurveTo(left - 1.4 + j(1.4), (top + bottom) * 0.5, left + j(1.0), top + r);

  ctx.quadraticCurveTo(left + j(1.2), top + j(1.2), left + r, top + j(1.1));
  ctx.closePath();
}

export function drawBubbleFrame(canvas, bubbleW, bubbleH, moodKey, tailFromRightPx, seed = 41) {
  const theme = MOOD_THEME[moodKey] || MOOD_THEME.HAPPY;
  const pad = 16;
  const tailSpace = 20;
  const cssW = Math.max(120, Math.round(bubbleW + pad * 2));
  const cssH = Math.max(80, Math.round(bubbleH + pad * 2));
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);

  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const left = pad;
  const top = pad;
  const right = pad + bubbleW;
  const bottom = pad + bubbleH - tailSpace;
  const r = Math.min(24, (bottom - top) * 0.34, (right - left) * 0.16);
  const clampedTailFromRight = Math.max(46, Math.min(bubbleW - 46, tailFromRightPx));
  const tailTipX = right - clampedTailFromRight;
  const tailTipY = bottom + 19;
  const tailBaseHalf = 11.5;

  ctx.save();
  ctx.shadowColor = 'rgba(14, 24, 44, 0.38)';
  ctx.shadowBlur = 11;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  buildBubblePath(ctx, left, top, right, bottom, r, tailTipX, tailTipY, tailBaseHalf, null);
  const grad = ctx.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, theme.paperTop);
  grad.addColorStop(1, theme.paperBot);
  ctx.fillStyle = grad;
  ctx.globalAlpha = 0.97;
  ctx.fill();
  ctx.restore();

  ctx.save();
  buildBubblePath(ctx, left, top, right, bottom, r, tailTipX, tailTipY, tailBaseHalf, null);
  ctx.clip();
  const rnd = mulberry32(seed + moodKey.length * 97);
  ctx.strokeStyle = theme.innerLine;
  ctx.globalAlpha = 0.11;
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 42; i++) {
    const gx = left + rnd() * (right - left);
    const gy = top + rnd() * (bottom - top);
    const len = 8 + rnd() * 18;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + len, gy - len * 0.18 + (rnd() - 0.5) * 1.6);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.16;
  ctx.fillStyle = theme.bg;
  ctx.beginPath();
  ctx.ellipse(right - 14, bottom - 6, 48, 22, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(left + 20, top + 10, 42, 18, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  const inOff = 5.5;
  const inR = Math.max(8, r - 4.5);
  ctx.strokeStyle = theme.innerLine;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([10, 4, 22, 3]);
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.roundRect(left + inOff, top + inOff, (right - left) - inOff * 2, (bottom - top) - inOff * 2, inR);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = theme.strokeMain;
  ctx.lineWidth = 3.2;
  ctx.globalAlpha = 0.96;
  buildBubblePath(ctx, left, top, right, bottom, r, tailTipX, tailTipY, tailBaseHalf, null);
  ctx.stroke();

  const jitter = mulberry32(seed + 1337);
  ctx.strokeStyle = theme.strokeSketch;
  ctx.lineWidth = 1.35;
  ctx.globalAlpha = 0.58;
  buildBubblePath(ctx, left - 0.6, top + 0.5, right + 0.7, bottom - 0.4, r, tailTipX + 0.4, tailTipY - 0.3, tailBaseHalf, jitter);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = theme.accent;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(right - 16, top + 14, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.52;
  ctx.beginPath();
  ctx.arc(right - 25, top + 10, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return {
    tailOriginPct: `${Math.round(((bubbleW - clampedTailFromRight) / Math.max(1, bubbleW)) * 100)}%`,
  };
}

export function drawBadgeIcon(canvas, moodKey) {
  const theme = MOOD_THEME[moodKey] || MOOD_THEME.HAPPY;
  const size = 22;
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const type = theme.icon;
  if (type === 'burst') {

    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(10.5, 3.5);
    ctx.lineTo(10, 12.2);
    ctx.stroke();
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(9.8, 16.8, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(15.2, 5.2); ctx.lineTo(18.6, 3.2);
    ctx.moveTo(15.8, 9.6); ctx.lineTo(19.6, 9.2);
    ctx.moveTo(5.6, 5.4); ctx.lineTo(2.4, 3.4);
    ctx.stroke();
  } else if (type === 'vein') {

    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.2;
    const cx = 11, cy = 11;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 8); ctx.quadraticCurveTo(cx - 1.5, cy - 2, cx - 8, cy - 2);
    ctx.moveTo(cx + 2, cy - 8); ctx.quadraticCurveTo(cx + 1.5, cy - 2, cx + 8, cy - 2);
    ctx.moveTo(cx - 2, cy + 8); ctx.quadraticCurveTo(cx - 1.5, cy + 2, cx - 8, cy + 2);
    ctx.moveTo(cx + 2, cy + 8); ctx.quadraticCurveTo(cx + 1.5, cy + 2, cx + 8, cy + 2);
    ctx.stroke();
  } else if (type === 'sparkle') {

    ctx.fillStyle = theme.accent;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    const cx = 10.2, cy = 11.2, ro = 7.8, ri = 2.4;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rr = i % 2 === 0 ? ro : ri;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(17.8, 5.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'look') {

    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 1.9;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(2.4, 11);
    ctx.quadraticCurveTo(11, 3.2, 19.6, 11);
    ctx.quadraticCurveTo(11, 18.8, 2.4, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(9.0, 11, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(7.8, 9.7, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'sweat') {

    const drawDrop = (x, y, s) => {
      ctx.beginPath();
      ctx.moveTo(x, y - 6 * s);
      ctx.bezierCurveTo(x + 4.5 * s, y - 0.5 * s, x + 4.5 * s, y + 5 * s, x, y + 5 * s);
      ctx.bezierCurveTo(x - 4.5 * s, y + 5 * s, x - 4.5 * s, y - 0.5 * s, x, y - 6 * s);
      ctx.closePath();
      ctx.fillStyle = '#6FB7FF';
      ctx.fill();
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x - 1.2 * s, y + 1.0 * s, 1.1 * s, 0, Math.PI * 2);
      ctx.fill();
    };
    drawDrop(8.5, 11.8, 1.1);
    drawDrop(15.6, 7.6, 0.72);
  } else {

    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(3, 13.5);
    ctx.quadraticCurveTo(7.2, 8.8, 11, 13.5);
    ctx.quadraticCurveTo(14.8, 18.0, 19, 13.0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(5.5, 7.8);
    ctx.quadraticCurveTo(9, 4.8, 12.2, 7.8);
    ctx.stroke();
  }
}

export function parseHighlightSegments(rawText, highlightList = []) {
  const s = String(rawText || '');
  const baseSegments = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) baseSegments.push({ text: s.slice(last, m.index), hl: false });
    baseSegments.push({ text: m[1], hl: true });
    last = re.lastIndex;
  }
  if (last < s.length) baseSegments.push({ text: s.slice(last), hl: false });

  const phrases = (Array.isArray(highlightList) ? highlightList : [])
    .map((p) => String(p || '').trim())
    .filter((p) => p.length > 0)
    .sort((a, b) => b.length - a.length);

  if (!phrases.length) return baseSegments;

  const finalSegs = [];
  for (const seg of baseSegments) {
    if (seg.hl) {
      finalSegs.push(seg);
      continue;
    }
    let remaining = seg.text;
    while (remaining.length > 0) {
      let bestIdx = -1;
      let bestPhrase = '';
      for (const ph of phrases) {
        const idx = remaining.indexOf(ph);
        if (idx !== -1 && (bestIdx === -1 || idx < bestIdx || (idx === bestIdx && ph.length > bestPhrase.length))) {
          bestIdx = idx;
          bestPhrase = ph;
        }
      }
      if (bestIdx === -1) {
        finalSegs.push({ text: remaining, hl: false });
        break;
      }
      if (bestIdx > 0) finalSegs.push({ text: remaining.slice(0, bestIdx), hl: false });
      finalSegs.push({ text: bestPhrase, hl: true });
      remaining = remaining.slice(bestIdx + bestPhrase.length);
    }
  }
  return finalSegs;
}

export function renderBubbleText(container, rawText, highlightList = [], preset = 'compact') {
  while (container.firstChild) container.removeChild(container.firstChild);
  const segs = parseHighlightSegments(rawText, highlightList);
  const cleanText = segs.map((x) => x.text).join('');
  const charCount = Array.from(cleanText).length;

  let fontPx;
  if (preset === 'stream') {
    fontPx = charCount <= 24 ? 23.5 : charCount <= 44 ? 21.5 : charCount <= 80 ? 19.0 : 16.5;
  } else {
    fontPx = charCount <= 24 ? 18.5 : charCount <= 44 ? 17.0 : charCount <= 80 ? 15.2 : 13.8;
  }
  container.style.fontSize = `${fontPx}px`;

  const breakPunct = new Set(['，', '。', '！', '？', '；', '：', '、', '…', '—', '～', '」', '』', '》']);
  for (const seg of segs) {
    const host = seg.hl ? document.createElement('mark') : document.createDocumentFragment();
    if (seg.hl) {
      host.className = 'hl-pen';
      if (Array.from(seg.text).length <= 9) host.style.whiteSpace = 'nowrap';
    }
    const chars = Array.from(seg.text);
    let buf = '';
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      buf += ch;
      if (breakPunct.has(ch) && i < chars.length - 1) {
        host.appendChild(document.createTextNode(buf));
        host.appendChild(document.createElement('wbr'));
        buf = '';
      }
    }
    if (buf) host.appendChild(document.createTextNode(buf));
    container.appendChild(host);
  }
  return cleanText;
}

export function computeBubbleDuration(cleanText, requestedMs) {
  if (typeof requestedMs === 'number' && Number.isFinite(requestedMs) && requestedMs >= 1500 && requestedMs <= 20000) {
    return Math.round(requestedMs);
  }
  const len = Array.from(cleanText || '').length;
  return Math.max(4600, Math.min(18000, 2200 + len * 175));
}
