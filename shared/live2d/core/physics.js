/**
 * Canonical Physics3 Coupled Pendulum & One-Euro Filter Module (`src/core/physics.js`)
 *
 * Shared single-source 2nd-order spring-damper ODE physics solver for BOTH:
 * - Windows Electron v2 Desktop Pet (`src/renderer/`)
 * - Android WebView Bundle (`src/android/` -> `android-webview-bundle/`)
 *
 * Zero DOM / Electron / Node dependencies.
 * Handles idle slow breathing sway, eye-jelly, bangs/sidelocks/backhair/ahoge/ears/
 * whale-tail/ribbon/skirt inertia, drag sway, landing bounce, walk bounce, and reach damping.
 */

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

const MAX_SPRING_STEP = 1 / 60;
const MAX_PHYSICS_DT = 0.1;
const DRAG_SPEED_SCALE = 650; // Desktop pixels (DIP) per second
const DRAG_SPEED_LIMIT = 3 * DRAG_SPEED_SCALE;
const HAIR_STEP = 1 / 120;

function softLimit(value, limit) {
  return limit * Math.tanh(value / limit);
}

export class Spring1D {
  constructor(stiffness = 120, damping = 12) {
    this.k = stiffness;
    this.c = damping;
    this.x = 0;
    this.v = 0;
  }

  reset(val = 0) {
    this.x = val;
    this.v = 0;
  }

  step(target, dt, impulse = 0) {
    const elapsed = clamp(dt, 0, MAX_PHYSICS_DT);
    if (elapsed === 0) return this.x;
    const steps = Math.ceil(elapsed / MAX_SPRING_STEP);
    const h = elapsed / steps;
    for (let i = 0; i < steps; i++) {
      const a = this.k * (target - this.x) - this.c * this.v + impulse;
      this.v = clamp(this.v + a * h, -35, 35);
      this.x = clamp(this.x + this.v * h, -3.5, 3.5);
    }
    return this.x;
  }
}

export class MultiPendulumChain {
  /**
   * @param {Array<{stiffness:number, damping:number, reaction?:number, coupling?:number}>} links
   */
  constructor(links) {
    this.links = links.map((cfg) => ({
      spring: new Spring1D(cfg.stiffness, cfg.damping),
      reaction: cfg.reaction ?? 1.0,
      coupling: cfg.coupling ?? 1.35,
    }));
  }

  reset(val = 0) {
    for (const link of this.links) {
      link.spring.reset(val);
    }
  }

  impulse(idx, dv) {
    if (this.links[idx]) {
      this.links[idx].spring.v += dv;
    }
  }

  step(baseTarget, dt, rootImpulse = 0) {
    const out = [];
    let prevX = baseTarget;
    let prevV = 0;
    for (let i = 0; i < this.links.length; i++) {
      const link = this.links[i];
      const target = i === 0 ? baseTarget : prevX * link.coupling;
      const imp = i === 0 ? rootImpulse * link.reaction : prevV * 0.14 * link.reaction;
      const x = link.spring.step(target, dt, imp);
      out.push(x);
      prevX = x;
      prevV = link.spring.v;
    }
    return out;
  }
}

export class OneEuroFilter {
  constructor(minCutoff = 1.6, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }

  _alpha(cutoff, dt) {
    const tau = 1.0 / (2.0 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 0.001));
  }

  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const h = Math.max(dt, 0.001);
    const dx = (x - this.xPrev) / h;
    const aD = this._alpha(this.dCutoff, h);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this._alpha(cutoff, h);
    const xHat = aX * x + (1 - aX) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }

  reset(val = 0) {
    this.xPrev = val;
    this.dxPrev = 0;
  }
}

export class PetPhysicsSystem {
  constructor() {
    this.bangsX = new Spring1D(135, 11.5);
    this.bangsY = new Spring1D(160, 13.0);

    this.sideHairL = new MultiPendulumChain([
      { stiffness: 92, damping: 16, coupling: 1.0 },
      { stiffness: 70, damping: 15, coupling: 1.08 },
    ]);
    this.sideHairR = new MultiPendulumChain([
      { stiffness: 88, damping: 16, coupling: 1.0 },
      { stiffness: 68, damping: 15, coupling: 1.08 },
    ]);
    this.backHair = new MultiPendulumChain([
      { stiffness: 156, damping: 15, coupling: 1.0 },
      { stiffness: 111, damping: 13, coupling: 1.15 },
    ]);

    this.ahoge = new Spring1D(115, 4.8); // bouncy underdamped cowlick
    this.earL = new Spring1D(105, 8.2);
    this.earR = new Spring1D(105, 8.2);

    this.whaleTail = new MultiPendulumChain([
      { stiffness: 44, damping: 4.8, reaction: 1.0, coupling: 1.0 },
      { stiffness: 28, damping: 3.6, reaction: 1.0, coupling: 1.5 },
    ]);

    this.ribbon = new MultiPendulumChain([
      { stiffness: 76, damping: 5.2, reaction: 1.1, coupling: 1.0 },
      { stiffness: 46, damping: 3.8, reaction: 1.0, coupling: 1.35 },
    ]);

    this.skirt = new Spring1D(42, 5.6);
    this.chestY = new Spring1D(140, 10.5);
    this.hopY = new Spring1D(180, 12.2);
    this.dragSwayX = new Spring1D(75, 16);
    this.eyeJellyX = new Spring1D(160, 11.0);
    this.eyeJellyY = new Spring1D(160, 11.0);

    this.dragDeltaX = 0;
    this.dragDeltaY = 0;
    this.dragVelocityX = 0;
    this.dragVelocityY = 0;
    this.hairVelocity = 0;
    this.hairCruiseVelocity = 0;

    this.prevHeadX = 0;
    this.prevHeadY = 0;
    this.prevHeadZ = 0;
    this.prevBodyX = 0;
    this.prevGazeX = 0;
    this.prevGazeY = 0;
  }

  reset() {
    this.bangsX.reset(0);
    this.bangsY.reset(0);
    this.sideHairL.reset(0);
    this.sideHairR.reset(0);
    this.backHair.reset(0);
    this.ahoge.reset(0);
    this.earL.reset(0);
    this.earR.reset(0);
    this.whaleTail.reset(0);
    this.ribbon.reset(0);
    this.skirt.reset(0);
    this.chestY.reset(0);
    this.hopY.reset(0);
    this.dragSwayX.reset(0);
    this.eyeJellyX.reset(0);
    this.eyeJellyY.reset(0);
    this.dragDeltaX = 0;
    this.dragDeltaY = 0;
    this.dragVelocityX = 0;
    this.dragVelocityY = 0;
    this.hairVelocity = 0;
    this.hairCruiseVelocity = 0;
    this.prevHeadX = 0;
    this.prevHeadY = 0;
    this.prevHeadZ = 0;
    this.prevBodyX = 0;
    this.prevGazeX = 0;
    this.prevGazeY = 0;
  }

  impulsePat() {
    this.hopY.v += 1.65;
    this.chestY.v -= 0.95;
    this.ahoge.v += 14.0;
    this.earL.v += 9.5;
    this.earR.v += 9.5;
    this.whaleTail.impulse(0, 6.5);
  }

  impulseHeadPat() {
    this.hopY.v += 1.45;
    this.chestY.v -= 0.80;
    this.ahoge.v += 19.5;
    this.earL.v += 12.5;
    this.earR.v += 12.5;
    this.bangsY.v -= 3.2;
    this.whaleTail.impulse(0, 6.0);
  }

  impulsePokeCheek() {
    this.dragSwayX.v -= 4.2;
    this.ahoge.v -= 9.5;
    this.earL.v -= 6.5;
    this.earR.v -= 6.5;
    this.bangsX.v -= 2.8;
    this.whaleTail.impulse(0, -4.5);
  }

  impulseTailPull() {
    this.hopY.v += 2.05;
    this.ahoge.v += 13.0;
    this.earL.v += 8.5;
    this.earR.v += 8.5;
    this.whaleTail.impulse(0, 15.5);
    this.whaleTail.impulse(1, 12.0);
    this.skirt.v += 1.9;
  }

  impulseBellyHop() {
    this.hopY.v += 2.45;
    this.chestY.v -= 1.25;
    this.ahoge.v += 11.5;
    this.earL.v += 7.5;
    this.earR.v += 7.5;
    this.skirt.v += 2.2;
    this.whaleTail.impulse(0, 9.0);
  }

  impulseFeedBounce() {
    this.hopY.v += 1.35;
    this.ahoge.v += 10.5;
    this.earL.v += 7.0;
    this.earR.v += 7.0;
    this.whaleTail.impulse(0, 7.5);
  }

  impulseLanding() {
    this.hopY.v -= 1.35;
    this.chestY.v += 0.85;
    this.ahoge.v -= 9.5;
    this.earL.v -= 4.5;
    this.earR.v -= 4.5;
    this.skirt.v += 1.1;
  }

  impulseWake() {
    this.hopY.v += 1.15;
    this.ahoge.v += 11.0;
    this.earL.v += 7.5;
    this.earR.v += 7.5;
    this.whaleTail.impulse(0, 5.2);
  }

  impulseMood(mood) {
    if (mood === 'happy' || mood === 'excited' || mood === 'completed') {
      this.ahoge.v += 7.0;
      this.earL.v += 4.2;
      this.earR.v += 4.2;
    } else if (mood === 'dislike' || mood === 'pout') {
      this.ahoge.v -= 7.5;
      this.earL.v -= 4.5;
      this.earR.v -= 4.5;
    } else if (mood === 'surprised' || mood === 'shocked') {
      this.ahoge.v += 10.5;
      this.earL.v += 6.0;
      this.earR.v += 6.0;
    } else if (mood === 'existential') {
      this.ahoge.v -= 8.5;
      this.earL.v -= 6.5;
      this.earR.v -= 6.5;
      this.whaleTail.impulse(0, 3.2);
    }
  }

  impulseExpression(name) {
    if (name === 'completed' || name === 'working' || name === 'happy') {
      this.ahoge.v += 7.5;
      this.earL.v += 4.5;
      this.earR.v += 4.5;
    } else if (name === 'failed' || name === 'pout' || name === 'dislike') {
      this.ahoge.v -= 8.0;
      this.earL.v -= 5.0;
      this.earR.v -= 5.0;
    } else if (name === 'waiting' || name === 'curious') {
      this.ahoge.v += 6.0;
      this.earR.v += 5.5;
    } else if (name === 'surprised') {
      this.ahoge.v += 10.5;
      this.earL.v += 6.0;
      this.earR.v += 6.0;
    }
  }

  impulseDrag(dx, dy, dropped) {
    if (dropped) {
      this.impulseLanding();
      return;
    }
    // Window movement arrives as deltas. Coalesce events until the next physics step.
    this.dragDeltaX += dx;
    this.dragDeltaY += dy;
  }

  step(dt, input = {}) {
    const h = Math.max(dt, 0.001);
    const sampledVelocity = -this.dragDeltaX / h;
    if (dt > 0) {
      const follow = 1 - Math.exp(-h / 0.055);
      const lateral = clamp(sampledVelocity, -DRAG_SPEED_LIMIT, DRAG_SPEED_LIMIT);
      const vertical = clamp(-this.dragDeltaY / h, -DRAG_SPEED_LIMIT, DRAG_SPEED_LIMIT);
      this.dragVelocityX += (lateral - this.dragVelocityX) * follow;
      this.dragVelocityY += (vertical - this.dragVelocityY) * follow;
      this.dragDeltaX = 0;
      this.dragDeltaY = 0;
    }
    const headX = input.headX || 0;
    const headY = input.headY || 0;
    const headZ = input.headZ || 0;
    const bodyX = input.bodyX || 0;
    const gazeX = input.gazeX || 0;
    const gazeY = input.gazeY || 0;

    const dHX = (headX - this.prevHeadX) / h;
    const dHY = (headY - this.prevHeadY) / h;
    const dHZ = (headZ - this.prevHeadZ) / h;
    const dBX = (bodyX - this.prevBodyX) / h;
    const dGX = (gazeX - this.prevGazeX) / h;
    const dGY = (gazeY - this.prevGazeY) / h;

    this.prevHeadX = headX;
    this.prevHeadY = headY;
    this.prevHeadZ = headZ;
    this.prevBodyX = bodyX;
    this.prevGazeX = gazeX;
    this.prevGazeY = gazeY;

    const pScale = input.physicsStrength ?? 1.0;
    const hSway = pScale * 0.78;
    const tWag = pScale * 0.65;
    const t = input.simTime || 0;

    const trailBias = input.trailBias || 0;
    const dragTarget = input.dragTarget || 0;
    const windGust = (input.wind || 0) * (0.85 + 0.25 * Math.sin(t * 4.8));
    const swayIdle = Math.sin(t * 1.25) * 0.008;

    const dragX = Math.tanh(this.dragVelocityX / DRAG_SPEED_SCALE);
    const dragY = Math.tanh(this.dragVelocityY / DRAG_SPEED_SCALE);
    const dragSway = this.dragSwayX.step(dragTarget + dragX * 0.38, dt) * pScale;
    const hop = this.hopY.step(dragY * 0.12, dt) * pScale;
    const chestBounce = this.chestY.step(0, dt, -hop * 6.0) * pScale;

    const bangsSX = this.bangsX.step(
      windGust * 0.055 + swayIdle + dragSway * 0.17 + trailBias * 0.10,
      dt,
      (-dHX * 0.015 - dHZ * 0.022) * hSway
    );
    const bangsSY = this.bangsY.step(0, dt, (-dHY * 0.012 - hop * 2.1) * hSway);

    const turn = (-dHX * 0.00023 - dHZ * 0.00034 - dBX * 0.00024) * hSway;

    // Two time-weighted velocity estimates give a smooth inertial load at
    // starts and stops. At steady speed only the small slip term remains.
    // Bound the load after filtering so sparse, coalesced events retain their weight.
    const speedScale = DRAG_SPEED_SCALE * Math.sqrt(clamp((input.petWidth ?? 90) / 90, 0.6, 4.0));
    const elapsed = clamp(dt, 0, MAX_PHYSICS_DT);
    const hairSteps = Math.max(1, Math.ceil(elapsed / HAIR_STEP));
    const hairDt = elapsed / hairSteps;
    const fastFollow = 1 - Math.exp(-hairDt / 0.065);
    const slowFollow = 1 - Math.exp(-hairDt / 0.25);
    const hairWind = windGust * 0.085 + trailBias * 0.18 + turn * 1.5;
    let inertia = 0;
    let midAngle = 0;
    let tipAngle = 0;
    for (let i = 0; i < hairSteps; i++) {
      this.hairVelocity += (sampledVelocity - this.hairVelocity) * fastFollow;
      this.hairCruiseVelocity += (sampledVelocity - this.hairCruiseVelocity) * slowFollow;
      inertia = Math.tanh((this.hairVelocity - this.hairCruiseVelocity) / (speedScale * 0.62));
      const slip = Math.tanh(this.hairVelocity / speedScale) * 0.066;
      // Use less inertial drive as travel slows, keeping the braking rebound smaller.
      const travelling = Math.tanh(Math.abs(this.hairVelocity) / (speedScale * 0.48));
      const bend = hairWind + (inertia * (0.18 + 0.26 * travelling) + slip) * pScale;
      [midAngle, tipAngle] = this.backHair.step(softLimit(bend, 0.31), hairDt);
    }
    const backS = softLimit(midAngle, 0.48);
    const backTip = softLimit(tipAngle, 0.49);

    const sideTarget = windGust * 0.062 + (inertia * 0.13 + dragX * 0.04) * pScale + trailBias * 0.10 + turn;
    const [sideL, sideLTip] = this.sideHairL.step(softLimit(sideTarget + swayIdle, 0.11), dt);
    const [sideR, sideRTip] = this.sideHairR.step(softLimit(sideTarget - swayIdle, 0.11), dt);

    const ahogeBias = (input.ahogeBias || 0) + (input.thinkAhoge || 0);
    const ahogeAngle = this.ahoge.step(
      windGust * 0.34 + ahogeBias + Math.sin(t * 1.9) * 0.028 + dragSway * 0.26 + inertia * 0.09 * pScale + trailBias * 0.22,
      dt,
      (-dHZ * 0.058 - dHX * 0.032 - hop * 8.5) * pScale
    );

    const earDrop = input.earDrop || 0;
    const earLSpring = this.earL.step(
      earDrop * 0.22 + Math.sin(t * 1.4) * 0.012,
      dt,
      (-dHY * 0.012 - hop * 3.8) * pScale
    );
    const earRSpring = this.earR.step(
      earDrop * 0.22 + Math.sin(t * 1.4 + 0.35) * 0.012,
      dt,
      (-dHY * 0.012 - hop * 3.8) * pScale
    );

    const tailBoost = input.tailBoost || 0;
    const wagFreq = input.tailFreq ?? (tailBoost > 0.5 ? 5.6 : 1.45);
    const wagAmp = (input.tailAmp ?? (tailBoost > 0.5 ? 0.26 : 0.062)) * tWag;
    const tailBias = input.tailBias || 0;
    const tailTarget = Math.sin(t * wagFreq) * wagAmp + tailBias + windGust * 0.08 + dragSway * 0.24 + trailBias * 0.28;
    const [tailBaseA, tailTipA] = this.whaleTail.step(
      tailTarget,
      dt,
      (-dBX * 0.024 - dHZ * 0.015) * tWag
    );

    const [ribbonBase, ribbonTip] = this.ribbon.step(
      windGust * 0.14 + dragSway * 0.28 + swayIdle * 1.5 + trailBias * 0.14,
      dt,
      (-dHZ * 0.03 - dHX * 0.02) * hSway
    );

    const skirtSway = this.skirt.step(
      windGust * 0.08 + dragSway * 0.23 + trailBias * 0.16,
      dt,
      (-dBX * 0.028) * pScale
    );

    const eyeJellyX = this.eyeJellyX.step(0, dt, clamp(dGX * 0.08 + dHX * 0.004, -3, 3) * pScale);
    const eyeJellyY = this.eyeJellyY.step(0, dt, clamp(dGY * 0.08 + dHY * 0.004, -3, 3) * pScale);

    return {
      dragSway,
      hop,
      chestBounce,
      bangsSX,
      bangsSY,
      sideL,
      sideLTip,
      sideR,
      sideRTip,
      backS,
      backTip,
      ahogeAngle,
      earLSpring,
      earRSpring,
      tailBaseA,
      tailTipA,
      ribbonBase,
      ribbonTip,
      skirtSway,
      eyeJellyX,
      eyeJellyY,
    };
  }
}
