// Sea Salt Cottage x Dafeiyu — Mobile Touch/Pointer Controls (Pure Free Standalone Edition)
// One lightweight HUD at every width. Explicit HD/debug modes keep their own controls.
(function () {
  'use strict';

  function isMobileMode() {
    const q = new URLSearchParams(location.search);
    return !(q.get('mobile') === '0' || q.get('mobile') === 'false' || q.get('hd') === '1');
  }

  if (!isMobileMode()) return;

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k === 'onclick') node.addEventListener('click', v);
      else if (v !== undefined && v !== null) node[k] = v;
    }
    for (const c of children) {
      if (c === null || c === undefined) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function mountMobileHUD() {
    document.body.classList.add('mobile-mode');

    // 1) Compact Top-Left Counter Pill (👥 X人 · 🍚 X碗 · 🎮 X局) + Click to toggle 📊 Stats Popover
    const badgeChildren = [
      el('span', {}, ['👥', el('b', { id: 'mobUniqueCount', textContent: '0' }), '人']),
      el('span', { style: 'opacity:.5;', textContent: '·' }),
      el('span', {}, ['🍚', el('b', { id: 'mobRiceCount', textContent: '0' }), '碗']),
      el('span', { style: 'opacity:.5;', textContent: '·' }),
      el('span', {}, ['🎮', el('b', { id: 'mobGamesCount', textContent: '0' }), '局']),
    ];

    const topBadge = el('div', {
      id: 'mobTopBadge',
      role: 'button',
      tabIndex: 0,
      title: '点击查看小屋数据统计',
      onclick: (e) => {
        e.stopPropagation();
        if (window.__COMPANION_HUB && window.__COMPANION_HUB.toggleStatsPopover) {
          window.__COMPANION_HUB.toggleStatsPopover();
        }
      },
    }, badgeChildren);
    topBadge.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        topBadge.click();
      }
    });
    document.body.appendChild(topBadge);

    // 2) Bottom-Left Visual Virtual Joystick (supports BOTH touch AND desktop mouse drag!)
    const knob = el('div', { className: 'mob-joy-knob', id: 'mobJoyKnob' }, [
      el('div', { className: 'mob-joy-knob-inner' }),
    ]);
    const joyBase = el('div', { id: 'mobJoystick', role: 'application', 'aria-label': '虚拟摇杆' }, [
      el('span', { className: 'mob-joy-arrow up', textContent: '▲' }),
      el('span', { className: 'mob-joy-arrow down', textContent: '▼' }),
      el('span', { className: 'mob-joy-arrow left', textContent: '◀' }),
      el('span', { className: 'mob-joy-arrow right', textContent: '▶' }),
      knob,
    ]);
    document.body.appendChild(joyBase);

    const MAX_R = 40;
    let activePointerId = null;

    function setJoyVector(dxPx, dyPx) {
      const dist = Math.hypot(dxPx, dyPx);
      const clamped = Math.min(MAX_R, dist);
      const ang = Math.atan2(dyPx, dxPx);
      const cx = dist > 0.5 ? Math.cos(ang) * clamped : 0;
      const cy = dist > 0.5 ? Math.sin(ang) * clamped : 0;
      knob.style.transform = `translate(calc(-50% + ${cx.toFixed(1)}px), calc(-50% + ${cy.toFixed(1)}px))`;
      if (window.__ROAM && window.__ROAM.walk) {
        window.__ROAM.walk.virtualJoy = {
          dx: cx / MAX_R,
          dy: cy / MAX_R,
        };
      }
    }

    function updateFromClient(clientX, clientY) {
      const rect = joyBase.getBoundingClientRect();
      setJoyVector(clientX - (rect.left + rect.width * 0.5), clientY - (rect.top + rect.height * 0.5));
    }

    function resetJoy() {
      activePointerId = null;
      joyBase.classList.remove('active');
      setJoyVector(0, 0);
    }

    joyBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      activePointerId = e.pointerId;
      joyBase.classList.add('active');
      if (joyBase.setPointerCapture) {
        try { joyBase.setPointerCapture(e.pointerId); } catch {}
      }
      updateFromClient(e.clientX, e.clientY);
    });
    joyBase.addEventListener('pointermove', (e) => {
      if (activePointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      updateFromClient(e.clientX, e.clientY);
    });
    joyBase.addEventListener('pointerup', (e) => {
      if (activePointerId !== e.pointerId) return;
      e.stopPropagation();
      resetJoy();
    });
    joyBase.addEventListener('pointercancel', (e) => {
      if (activePointerId !== e.pointerId) return;
      resetJoy();
    });
    for (const evt of ['mousedown', 'touchstart', 'touchmove']) {
      joyBase.addEventListener(evt, (e) => e.stopPropagation(), { passive: false });
    }

    // 3) Bottom-Right Thumb Action Buttons (>= 52px): 打米饭 / 玩游戏 / 看跳舞 / 换表情
    const btnRice = el('button', {
      type: 'button',
      className: 'mob-act-btn primary',
      id: 'mobBtnRice',
      onclick: (event) => {
        if (window.__COMPANION_HUB && window.__COMPANION_HUB.feedRice) {
          window.__COMPANION_HUB.feedRice(event);
        }
      },
    }, [
      el('span', { className: 'mob-act-ico', textContent: '🍚' }),
      el('span', { className: 'mob-act-lbl', textContent: '打米饭' }),
    ]);

    const btnGame = el('button', {
      type: 'button',
      className: 'mob-act-btn sky',
      id: 'mobBtnGame',
      onclick: () => {
        if (window.__TV_ARCADE && window.__TV_ARCADE.open) {
          window.__TV_ARCADE.open('gomoku');
        }
      },
    }, [
      el('span', { className: 'mob-act-ico', textContent: '🎮' }),
      el('span', { className: 'mob-act-lbl', textContent: '玩游戏' }),
    ]);

    const btnDance = el('button', {
      type: 'button',
      className: 'mob-act-btn rose',
      id: 'mobBtnDance',
      onclick: (event) => {
        if (window.__ROOM_AUDIO) {
          if (window.__ROOM_AUDIO.unlock) window.__ROOM_AUDIO.unlock();
          if (window.__ROOM_AUDIO.preloadDanceMusic) window.__ROOM_AUDIO.preloadDanceMusic();
        }
        if (window.__COMPANION_HUB && window.__COMPANION_HUB.watchDance) {
          window.__COMPANION_HUB.watchDance(event);
        }
      },
    }, [
      el('span', { className: 'mob-act-ico', textContent: '💃' }),
      el('span', { className: 'mob-act-lbl', textContent: '看跳舞' }),
    ]);

    const btnFace = el('button', {
      type: 'button',
      className: 'mob-act-btn cream',
      id: 'mobBtnFace',
      onclick: () => {
        const r = window.__ROAM;
        if (!r) return;
        if (r.cycleAdultFace) r.cycleAdultFace();
        if (r.triggerEmote && r.walk && r.walk.moveSpeedRatio < 0.08) {
          r.triggerEmote('Wave');
        }
      },
    }, [
      el('span', { className: 'mob-act-ico', textContent: '😊' }),
      el('span', { className: 'mob-act-lbl', textContent: '换表情' }),
    ]);

    const btnJump = el('button', {
      type: 'button',
      className: 'mob-act-btn mint jump',
      id: 'mobBtnJump',
      'aria-label': '跳跃',
      onclick: () => {
        window.__ROAM?.walk?.jump?.();
      },
    }, [
      el('span', { className: 'mob-act-ico', textContent: '🦘' }),
      el('span', { className: 'mob-act-lbl', textContent: '跳' }),
    ]);

    const actionsWrap = el('div', { id: 'mobActions' }, [
      el('div', { className: 'mob-act-col-jump' }, [btnJump]),
      el('div', { className: 'mob-act-col-left' }, [btnFace, btnGame]),
      el('div', { className: 'mob-act-col-right' }, [btnDance, btnRice]),
    ]);
    for (const evt of ['mousedown', 'touchstart']) {
      actionsWrap.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    }
    document.body.appendChild(actionsWrap);

    joyBase.addEventListener('lostpointercapture', resetJoy);
    window.addEventListener('blur', resetJoy);
    window.__MOBILE_HUD = { setJoyVector, resetJoy };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountMobileHUD);
  } else {
    mountMobileHUD();
  }
})();
