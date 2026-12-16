// Registered beside the original shell. The service activates poses only in a shell-armed take.
import { BODY_UV, Live2DRigKernel } from '../live2d/core/rig-kernel.js';

function screenPoint(kernel, kin, uv, mvp) {
  const [x, y] = kernel.anchors.bodyUVToModel(...uv);
  const [dx, dy] = kin.evalBodyVertex(x, y, ...uv);
  const tip = uv===BODY_UV.footCenter ? [dx,dy] :
    kernel.onSleeve(kin.pose,kin,uv===BODY_UV.leftFinger?-1:1,uv[1],dx,dy);
  return kernel.engine.projectPoint(...tip, 0, mvp).slice(0, 2);
}

// The frozen bridge issues a synchronous render before returning from setPose.
// Both wrists use the shared elbow joints. The calibrated contact hand
// and foot stay exactly on their production tracks. Restore the method in finally.
function push(opts) {
  const proto = Live2DRigKernel.prototype;
  const render = proto.renderPose;
  let projected;
  proto.renderPose = function (pose, phys, timing) {
    const active = opts.facing >= 0 ? 'right' : 'left';
    const support = opts.facing >= 0 ? 'left' : 'right';
    const both = { ...pose };
    both[support+'Lift']=(pose[active+'Lift']||0)*.95;
    both[support+'Bend']=(pose[active+'Bend']||0)*.95;
    const frame = render.call(this, both, phys, timing);
    const kin = this.buildKinematics(both, phys, timing.effWind || 0);
    kin.pose = both;
    const mvp = this.engine.computeMVP();
    projected = {
      left: screenPoint(this, kin, BODY_UV.leftFinger, mvp),
      right: screenPoint(this, kin, BODY_UV.rightFinger, mvp),
      foot: screenPoint(this, kin, BODY_UV.footCenter, mvp),
    };
    return frame;
  };
  try {
    const pose = window.dafeiyuLive2D.setPose(opts);
    if (!projected) throw new Error('PUSH did not render');
    return { ...pose, points: projected };
  } finally {
    proto.renderPose = render;
  }
}

export function pose(opts) {
  if (opts.state === 'push') return push(opts);
  const result = window.dafeiyuLive2D.setPose(opts);
  if (opts.state === 'eat_rice') {
    const remaining = 1 - Math.min(1, Math.max(0, opts.eatProgress));
    // The original rim masks most of the mound. Disappear the last few grains
    // behind the lip and let the remaining steam clear as the bowl empties.
    document.getElementById('rice-mound-group').style.opacity = String(Math.min(1, remaining * 4));
    document.getElementById('rice-steam-group').style.opacity = String(Math.min(1, remaining * 3));
  }
  return result;
}

export function reset() {
  document.getElementById('rice-mound-group').style.removeProperty('opacity');
  document.getElementById('rice-steam-group').style.removeProperty('opacity');
}

// Class toggling uses packaged CSS, with the WebView's original self-only CSP.
export function captureQuestion(show, fifth = false) {
  const target = document.querySelector('#prop-shock-fx');
  const svg = target?.querySelector('#shock-fx-svg');
  if (!svg) return false;
  // Keep the original artwork and move both marks clear of the hair only in row 5.
  svg.setAttribute('viewBox', show === true && fifth === true ? '-14 0 124 94' : '0 0 124 94');
  target.classList.toggle('capture-question', show === true);
  if (!show) return !target.classList.contains('capture-question');
  const symbols = [...target.querySelectorAll('.shock-q')];
  return symbols.length === 2 && getComputedStyle(target).opacity === '1'
    && getComputedStyle(target.querySelector('.shock-sweat')).display === 'none'
    && symbols.every(el => getComputedStyle(el).opacity === '1'
      && getComputedStyle(el).animationName === 'none');
}
window.dafeiyuMaster124 = Object.freeze({pose, reset, captureQuestion});
