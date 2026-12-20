import { Live2DEngine } from './core/engine.js';
import { PetPhysicsSystem, OneEuroFilter } from './core/physics.js';
import { Live2DRigKernel, NaturalBlinkController, evaluateChoreography, loadManifestAndLayers } from './core/rig-kernel.js';
import { MOOD_THEME, drawBubbleFrame, drawBadgeIcon, renderBubbleText, computeBubbleDuration } from './bubble-art.mjs';

const el = id => document.getElementById(id);
const bubble = el('bubble');
const engine = new Live2DEngine(el('pet'));
const loaded = await loadManifestAndLayers(engine, 'fish://view/assets/parts/');
if (loaded.errors.length) throw Error('Missing layers');
const rig = new Live2DRigKernel({ engine, ...loaded });
const physics = new PetPhysicsSystem();
const blink = new NaturalBlinkController();
const x = new OneEuroFilter(1.4, .035, 1), y = new OneEuroFilter(1.4, .035, 1);
engine.zoom = .96;
engine.panX = .015;
engine.panY = -.025;
let message, start, duration, preset = 'stream', last = performance.now();

function resize() {
  engine.resize();
  if (!message) return;
  const { mood, text, badge, highlight, durationMs } = message;
  const theme = MOOD_THEME[mood];
  bubble.hidden = false;
  for (const [key, value] of Object.entries({ ink: theme.ink, badge: theme.bg, accent: theme.accent })) {
    bubble.style.setProperty('--' + key, value);
  }
  el('badge').textContent = badge || theme.badge;
  drawBadgeIcon(el('icon'), mood);
  const words = el('words');
  const clean = renderBubbleText(words, text, highlight, preset);
  duration = computeBubbleDuration(clean, durationMs);
  let size = parseFloat(words.style.fontSize);
  while (bubble.offsetHeight > innerHeight * .36 - 14 && size > 10) {
    words.style.fontSize = (size -= .5) + 'px';
  }
  drawBubbleFrame(el('paper'), bubble.offsetWidth, bubble.offsetHeight, mood, bubble.offsetWidth * .42);
}

function frame(now) {
  const dt = Math.max(.001, Math.min(.05, (now - last) / 1000));
  last = now;
  if (message && now - start >= duration) {
    bubble.hidden = true;
    el('words').replaceChildren();
    message = null;
  }
  const s = now / 1000;
  const p = message || { mood: 'CALM', state: 'idle' };
  const phase = message ? Math.min(1, (now - start) / duration) : 0;
  const pose = evaluateChoreography(p.state, phase, p.facing || -1, p.mood.toLowerCase(), {
    simTime: s, gazeX: p.gazeX, gazeY: p.gazeY
  });
  pose.eyeBalance = true;
  pose.gazeX = x.filter(pose.gazeX, dt);
  pose.gazeY = y.filter(pose.gazeY, dt);
  const open = blink.step(dt, p.state !== 'sleep');
  pose.eyeL *= open;
  pose.eyeR *= open;
  if (message && p.state !== 'sleep') pose.mouthOpen = .12 + .3 * Math.abs(Math.sin(s * 13));
  const phys = physics.step(dt, { ...pose, simTime: s, petWidth: innerWidth });
  rig.renderPose(pose, phys, { simTime: s, effWind: pose.wind });
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
window.fish.ready(line => {
  preset = line.scalePreset || preset;
  message = { mood: 'HAPPY', state: 'watch', ...line };
  start = performance.now();
  physics.impulseMood(message.mood.toLowerCase());
  resize();
});
