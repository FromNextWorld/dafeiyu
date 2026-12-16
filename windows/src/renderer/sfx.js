/**
 * Pure Local WebAudio Micro-SFX Synthesizer (`src/renderer/sfx.js`)
 * Zero audio asset files, zero network calls, gentle low-gain bubbly/cat-chirp/chime UI sounds.
 * Automatically silent when muted or in Focus Mode.
 */
export class PetSfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.focusMode = false;
  }

  setMuted(muted) {
    this.muted = !!muted;
  }

  setFocusMode(focusMode) {
    this.focusMode = !!focusMode;
  }

  isAudible() {
    return !this.muted && !this.focusMode;
  }

  _ensureCtx() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
      return this.ctx;
    } catch {
      return null;
    }
  }

  _tone(ctx, { type = 'sine', f0 = 520, f1 = 760, start = 0, dur = 0.12, gain = 0.08 }) {
    const now = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.018, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  play(kind) {
    if (!this.isAudible()) return false;
    const ctx = this._ensureCtx();
    if (!ctx) return false;
    try {
      if (kind === 'pat') {
        // Soft bubbly cat-chirp
        this._tone(ctx, { type: 'sine', f0: 540, f1: 860, start: 0, dur: 0.11, gain: 0.075 });
        this._tone(ctx, { type: 'triangle', f0: 780, f1: 980, start: 0.07, dur: 0.09, gain: 0.055 });
      } else if (kind === 'poke') {
        // Playful bouncy cheek boop
        this._tone(ctx, { type: 'sine', f0: 460, f1: 310, start: 0, dur: 0.10, gain: 0.08 });
        this._tone(ctx, { type: 'sine', f0: 360, f1: 520, start: 0.08, dur: 0.09, gain: 0.05 });
      } else if (kind === 'startle') {
        // Ascending water-splash squeak for whale tail
        this._tone(ctx, { type: 'triangle', f0: 580, f1: 1180, start: 0, dur: 0.13, gain: 0.08 });
        this._tone(ctx, { type: 'sine', f0: 940, f1: 720, start: 0.10, dur: 0.11, gain: 0.055 });
      } else if (kind === 'giggle') {
        // Bright double-bubble giggle for belly apron
        this._tone(ctx, { type: 'sine', f0: 660, f1: 920, start: 0, dur: 0.09, gain: 0.07 });
        this._tone(ctx, { type: 'sine', f0: 820, f1: 1120, start: 0.09, dur: 0.11, gain: 0.065 });
      } else if (kind === 'feed') {
        // Cute nom-nom + sparkle chime
        this._tone(ctx, { type: 'sine', f0: 420, f1: 620, start: 0, dur: 0.08, gain: 0.07 });
        this._tone(ctx, { type: 'sine', f0: 520, f1: 760, start: 0.11, dur: 0.08, gain: 0.065 });
        this._tone(ctx, { type: 'triangle', f0: 880, f1: 1320, start: 0.22, dur: 0.16, gain: 0.055 });
      } else if (kind === 'chime') {
        // Gentle bell chime
        this._tone(ctx, { type: 'sine', f0: 784, f1: 784, start: 0, dur: 0.28, gain: 0.075 });
        this._tone(ctx, { type: 'sine', f0: 1046.5, f1: 1046.5, start: 0.14, dur: 0.36, gain: 0.07 });
      } else if (kind === 'wake') {
        // Soft rising wake-up drop
        this._tone(ctx, { type: 'sine', f0: 440, f1: 660, start: 0, dur: 0.14, gain: 0.06 });
      } else if (kind === 'typebeat') {
        // Very subtle water-droplet tick
        this._tone(ctx, { type: 'sine', f0: 720, f1: 840, start: 0, dur: 0.045, gain: 0.03 });
      } else {
        // Default soft bubble pop
        this._tone(ctx, { type: 'sine', f0: 520, f1: 720, start: 0, dur: 0.08, gain: 0.055 });
      }
      return true;
    } catch {
      return false;
    }
  }
}
