// Sea Salt Cottage Interactive Props & Live TV Mini-Game
// Real 3D pickup/return for Rice Bowl (E01), Game Controller (D04_A) + Live Wall TV Game (D02),
// Whale Plushie (E04), Steaming Rice Cooker (C06), Water-Wave Mood Lamp (E09), and Dual Seats (B01 / B05-03).
(function () {
  'use strict';
  window.__t667u_mods['js/interactions.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');

    // Wrap a set of world-space room meshes into a centered THREE.Group pivot with 100% identical rest placement
    function wrapPropPivot(scene, meshes, name, customPivot = null) {
      if (!meshes.length) return null;
      const box = new THREE.Box3();
      for (const m of meshes) {
        m.updateMatrixWorld(true);
        box.expandByObject(m);
      }
      const center = customPivot ? customPivot.clone() : box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group();
      pivot.name = name;
      pivot.position.copy(center);
      scene.add(pivot);
      pivot.updateMatrixWorld(true);

      for (const m of meshes) {
        m.updateMatrixWorld(true);
        pivot.attach(m);
        m.frustumCulled = false;
      }
      return { pivot, homePos: center.clone(), homeQuat: new THREE.Quaternion(), meshes };
    }

    // Floating 3D emoji / steam particle pool
    function createParticles(scene) {
      const pool = [];
      const texCache = {};
      function getTex(glyph) {
        if (texCache[glyph]) return texCache[glyph];
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const ctx = c.getContext('2d');
        ctx.font = '82px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(glyph, 64, 68);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        texCache[glyph] = t;
        return t;
      }

      function spawn(pos3, glyph, count = 1, spread = 0.08) {
        for (let i = 0; i < count; i++) {
          const mat = new THREE.SpriteMaterial({
            map: getTex(glyph),
            transparent: true,
            depthWrite: false,
            opacity: 0.95,
          });
          const sp = new THREE.Sprite(mat);
          sp.position.set(
            pos3.x + (Math.random() - 0.5) * spread,
            pos3.y + (Math.random() * 0.05),
            pos3.z + (Math.random() - 0.5) * spread
          );
          sp.scale.setScalar(0.11 + Math.random() * 0.04);
          sp.renderOrder = 8;
          scene.add(sp);
          pool.push({
            sp,
            vx: (Math.random() - 0.5) * 0.14,
            vy: 0.32 + Math.random() * 0.18,
            vz: (Math.random() - 0.5) * 0.14,
            age: 0,
            life: 1.05 + Math.random() * 0.35,
          });
        }
      }

      function update(dt) {
        for (let i = pool.length - 1; i >= 0; i--) {
          const p = pool[i];
          p.age += dt;
          if (p.age >= p.life) {
            scene.remove(p.sp);
            p.sp.material.dispose();
            pool.splice(i, 1);
            continue;
          }
          p.sp.position.x += p.vx * dt;
          p.sp.position.y += p.vy * dt;
          p.sp.position.z += p.vz * dt;
          p.sp.material.opacity = Math.max(0, 1.0 - p.age / p.life);
        }
      }
      return { spawn, update };
    }

    // Live Animated Mini-Game on Wall TV (D02-02 at [6.445, 1.100, -2.700], 0.952 x 0.536 m)
    function createTvMiniGame(scene) {
      const W = 512, H = 288;
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d');
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;

      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color(0xd8e0ea), // calibrated linear radiance for AgX colour pass
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.938, 0.522), mat);
      mesh.position.set(6.441, 1.100, -2.700);
      mesh.rotation.y = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.name = 'TV_Live_Whale_Game';
      scene.add(mesh);

      let active = false;
      let t = 0;
      let whaleY = 175, whaleVy = 0;
      let score = 0, combo = 0, flash = 0;
      const bowls = [
        { x: 360, y: 120, speed: 125 },
        { x: 540, y: 92, speed: 138 },
        { x: 700, y: 148, speed: 118 },
      ];

      function setOn(on) {
        active = !!on;
        mesh.visible = active;
        if (active) draw(0.016);
      }

      function mashAction() {
        if (!active) setOn(true);
        whaleVy = -260;
        flash = 1.0;
        score += 50;
        combo = Math.min(99, combo + 1);
      }

      function draw(dt) {
        if (!active) return;
        t += dt;
        if (flash > 0) flash = Math.max(0, flash - dt * 2.8);

        // Simple whale jump physics inside TV mini-game
        whaleVy += 520 * dt;
        whaleY += whaleVy * dt;
        if (whaleY > 186) {
          whaleY = 186;
          // Auto playful hops while Dafeiyu holds the gamepad
          whaleVy = Math.sin(t * 3.1) > 0.72 ? -210 : 0;
        }
        if (whaleY < 58) { whaleY = 58; whaleVy = 30; }

        // Sky & sea backdrop
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#bfe6ff');
        sky.addColorStop(0.58, '#e8f6ff');
        sky.addColorStop(0.60, '#5ba7e6');
        sky.addColorStop(1, '#2b6cb0');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);

        // Scrolling sea waves
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        for (let i = 0; i < 9; i++) {
          const wx = ((i * 80 - t * 95) % (W + 80) + (W + 80)) % (W + 80) - 40;
          ctx.beginPath();
          ctx.ellipse(wx, 185 + (i % 2) * 28, 36, 6, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Floating white rice bowls to catch
        for (const b of bowls) {
          b.x -= b.speed * dt;
          const by = b.y + Math.sin(t * 4.0 + b.x * 0.02) * 14;
          if (Math.hypot(b.x - 125, by - whaleY) < 42) {
            score += 100;
            combo++;
            flash = 0.85;
            b.x = W + 60 + Math.random() * 140;
            b.y = 75 + Math.random() * 95;
          } else if (b.x < -30) {
            b.x = W + 40 + Math.random() * 120;
            b.y = 75 + Math.random() * 95;
          }
          // Draw cute rice bowl
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(b.x, by - 4, 15, Math.PI, 0);
          ctx.fill();
          ctx.fillStyle = '#edf4ff';
          ctx.strokeStyle = '#3b6cc2';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(b.x, by - 2, 18, 0, Math.PI);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Draw cute blue whale hero
        ctx.save();
        ctx.translate(125, whaleY);
        ctx.rotate(Math.max(-0.28, Math.min(0.28, whaleVy * 0.0012)));
        // Tail
        ctx.fillStyle = '#2c67d6';
        ctx.beginPath();
        ctx.moveTo(-26, 4);
        ctx.lineTo(-48, -14);
        ctx.lineTo(-42, 4);
        ctx.lineTo(-48, 18);
        ctx.closePath();
        ctx.fill();
        // Chubby body
        ctx.fillStyle = '#478cf5';
        ctx.beginPath();
        ctx.ellipse(0, 0, 34, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        // Belly
        ctx.fillStyle = '#e8f3ff';
        ctx.beginPath();
        ctx.ellipse(4, 10, 24, 11, 0, 0, Math.PI);
        ctx.fill();
        // Shiny eye & blush
        ctx.fillStyle = '#182442';
        ctx.beginPath(); ctx.arc(14, -3, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(15.5, -4.5, 1.8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255, 130, 145, 0.72)';
        ctx.beginPath(); ctx.ellipse(20, 4, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();

        // Combo burst banner
        if (flash > 0.05) {
          ctx.fillStyle = `rgba(255, 215, 70, ${flash.toFixed(2)})`;
          ctx.font = 'bold 26px "Microsoft YaHei", sans-serif';
          ctx.fillText(`+100 香喷喷! x${combo}`, 165, 68 - (1 - flash) * 18);
        }

        // Top HUD bar
        ctx.fillStyle = 'rgba(20, 38, 72, 0.72)';
        ctx.fillRect(14, 12, W - 28, 34);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
        ctx.fillText('🐳 大肥鱼抢大白米饭 · P1 手柄已连接', 26, 35);
        ctx.fillStyle = '#ffe57f';
        ctx.fillText(`SCORE ${String(score).padStart(5, '0')}`, W - 155, 35);

        tex.needsUpdate = true;
      }

      return { mesh, setOn, mashAction, update: draw, get active() { return active; }, get score() { return score; } };
    }

    function createRoomInteractions({ scene, gltfScene, avatar, walk, camera, colour, showToast, onCarryChange, onCycleMood, getMoodName }) {
      const particles = createParticles(scene);
      const tvGame = createTvMiniGame(scene);

      // Collect prop meshes from room glTF
      const bowlMeshes = [];
      let riceFillMesh = null;
      const padMeshes = [];
      const plushMeshes = [];
      const cookerLidMeshes = [];
      const cookerAllMeshes = [];
      const lampMeshes = [];

      gltfScene.traverse((o) => {
        if (!o.isMesh) return;
        const n = o.name;
        if (n.startsWith('E01-')) {
          bowlMeshes.push(o);
          if (n === 'E01-X1_rice_fill_ATMOSPHERE') riceFillMesh = o;
        } else if (n.includes('_A_front_blue_dot')) {
          padMeshes.push(o);
        } else if (n.startsWith('E04-')) {
          plushMeshes.push(o);
        } else if (n === 'C06-02_lid_rim_handle_hinge') {
          cookerLidMeshes.push(o);
          cookerAllMeshes.push(o);
        } else if (n.startsWith('C06-')) {
          cookerAllMeshes.push(o);
        } else if (n.startsWith('E09-')) {
          lampMeshes.push(o);
        }
      });

      const bowlWrap = wrapPropPivot(scene, bowlMeshes, 'Interact_RiceBowl');
      const padWrap = wrapPropPivot(scene, padMeshes, 'Interact_GamepadA');
      const plushWrap = wrapPropPivot(scene, plushMeshes, 'Interact_WhalePlush');
      const cookerLidWrap = wrapPropPivot(scene, cookerLidMeshes, 'Interact_CookerLid', new THREE.Vector3(0.22, 1.09, -1.15));

      const riceOrigScale = riceFillMesh ? riceFillMesh.scale.clone() : new THREE.Vector3(1, 1, 1);
      const riceOrigPos = riceFillMesh ? riceFillMesh.position.clone() : new THREE.Vector3();
      const riceOrigQuat = riceFillMesh ? riceFillMesh.quaternion.clone() : new THREE.Quaternion();
      const riceGeomCenter = new THREE.Vector3();
      if (riceFillMesh && riceFillMesh.geometry) {
        if (!riceFillMesh.geometry.boundingBox) riceFillMesh.geometry.computeBoundingBox();
        if (riceFillMesh.geometry.boundingBox) riceFillMesh.geometry.boundingBox.getCenter(riceGeomCenter);
      }
      const _riceShift = new THREE.Vector3();
      let riceServings = 3; // 3 full bites per bowl; refillable at rice cooker C06!
      let cookerOpen = false;
      let cookerAngle = 0;

      // Water-wave nightlight 3 cozy moods
      const MOODS = [
        { name: '海盐晨光', boost: 1.00, sat: 1.30 },
        { name: '暖金午后', boost: 1.08, sat: 1.36 },
        { name: '静谧水波蓝', boost: 0.78, sat: 1.18 },
      ];
      let moodIdx = 0;

      function updateRiceVisual() {
        if (!riceFillMesh) return;
        if (riceServings <= 0) {
          riceFillMesh.visible = false;
        } else {
          riceFillMesh.visible = true;
          const frac = riceServings / 3;
          const sx = 0.82 + 0.18 * frac;
          const sy = 0.45 + 0.55 * frac;
          const sz = 0.82 + 0.18 * frac;
          riceFillMesh.scale.set(
            riceOrigScale.x * sx,
            riceOrigScale.y * sy,
            riceOrigScale.z * sz
          );
          _riceShift.set(
            riceOrigScale.x * (1.0 - sx) * riceGeomCenter.x,
            riceOrigScale.y * (1.0 - sy) * riceGeomCenter.y,
            riceOrigScale.z * (1.0 - sz) * riceGeomCenter.z
          ).applyQuaternion(riceOrigQuat);
          riceFillMesh.position.copy(riceOrigPos).add(_riceShift);
          riceFillMesh.position.y -= (1.0 - frac) * 0.020;
        }
      }

      // Movable carryable props catalog
      const props = {};
      if (bowlWrap) {
        props.bowl = {
          id: 'bowl',
          kind: 'bowl',
          label: '大白米饭碗',
          icon: '🍚',
          wrap: bowlWrap,
          approach: [2.36, 1.72], // Blender XY clear of B04 table
          holdForward: 0.048,
          holdUp: -0.002,
          holdScale: 0.94,
          holdLocalQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)),
        };
      }
      if (padWrap) {
        props.pad = {
          id: 'pad',
          kind: 'pad',
          label: '蓝点游戏手柄',
          icon: '🎮',
          wrap: padWrap,
          approach: [5.72, 2.70], // Blender XY in front of D01 cabinet
          holdForward: 0.044,
          holdUp: -0.012,
          holdScale: 0.94,
          // Rotate 90 deg Y so the 16 cm Z-span sits horizontally across Dafeiyu's two hands, tilted upward toward her face!
          holdLocalQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.55, Math.PI / 2, 0, 'YXZ')),
        };
      }
      if (plushWrap) {
        props.plush = {
          id: 'plush',
          kind: 'plush',
          label: '窗边小鲸鱼玩偶',
          icon: '🐳',
          wrap: plushWrap,
          approach: [5.46, 4.42],
          holdForward: 0.088,
          holdUp: 0.014,
          holdScale: 0.76,
          holdLocalQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, 0.42, -0.08, 'YXZ')),
        };
      }

      let carried = null; // current prop object or null

      function putDown(silent = false) {
        if (!carried) return;
        const prev = carried;
        prev.wrap.pivot.position.copy(prev.wrap.homePos);
        prev.wrap.pivot.quaternion.copy(prev.wrap.homeQuat);
        prev.wrap.pivot.scale.setScalar(1.0);
        carried = null;
        avatar.setCarriedKind(null);
        if (prev.id === 'pad') tvGame.setOn(false);
        onCarryChange && onCarryChange(null);
        if (!silent) showToast(`${prev.icon} 已把「${prev.label}」放回原处`);
      }

      function pickUp(propId, silent = false) {
        const prop = props[propId];
        if (!prop) return;
        if (carried && carried.id === prop.id) {
          putDown(silent);
          return;
        }
        if (carried) putDown(true);
        carried = prop;
        avatar.setCarriedKind(prop.kind);
        if (prop.id === 'pad') {
          tvGame.setOn(true);
          if (!silent) showToast('🎮 拿起游戏手柄！大电视游戏已开机 — 按 R 搓大招，按 E 坐垫子上玩，按 F 放回');
        } else if (prop.id === 'bowl') {
          if (!silent) showToast(riceServings > 0
            ? `🍚 端起大白米饭碗啦（剩 ${riceServings}/3 勺）！按 R 大口干饭，按 E 坐圆窝吃，按 F 放回`
            : '🍚 碗空啦！快去西墙小电饭煲按 F 盛满大白米饭~');
        } else if (prop.id === 'plush') {
          if (!silent) showToast('🐳 抱起窗边小鲸鱼玩偶啦！按 R 捏捏噗呜叫，按 F 放回窗台');
        }
        particles.spawn(prop.wrap.homePos, prop.icon, 2, 0.12);
        onCarryChange && onCarryChange(carried);
      }

      function useCarried(silent = false) {
        if (!carried) {
          if (!silent) showToast('手里空空的，靠近饭碗/手柄按 F 或直接点底部快捷按钮拿取~');
          return;
        }
        avatar.triggerActionBurst();
        const anchor = new THREE.Vector3();
        const q = new THREE.Quaternion();
        avatar.getHandsAnchor(anchor, q, { forward: 0.06, up: 0.06 });

        if (carried.id === 'bowl') {
          if (riceServings > 0) {
            riceServings--;
            updateRiceVisual();
            particles.spawn(anchor, '🍚', 3, 0.10);
            particles.spawn(anchor, '❤️', 2, 0.12);
            if (!silent) showToast(riceServings > 0
              ? `🍚 嚼嚼嚼~ 真香！碗里还剩 ${riceServings}/3 勺大白米饭`
              : '😋 吃光光啦！去西墙电饭煲（或点电饭煲）按 F 再盛一碗热米饭吧~');
          } else {
            particles.spawn(anchor, '💭', 2, 0.10);
            if (!silent) showToast('🍚 碗已经空啦~ 去西墙小电饭煲按 F 添满米饭！');
          }
        } else if (carried.id === 'pad') {
          tvGame.mashAction();
          particles.spawn(anchor, '✨', 3, 0.12);
          if (!silent) showToast(`🎮 搓出连招大招！电视得分：${tvGame.score}`);
        } else if (carried.id === 'plush') {
          particles.spawn(anchor, '🐳', 2, 0.12);
          particles.spawn(anchor, '❤️', 2, 0.12);
          if (!silent) showToast('🐳 噗呜~ 小鲸鱼玩偶软乎乎的！');
        }
      }

      function interactCooker() {
        cookerOpen = !cookerOpen;
        riceServings = 3;
        updateRiceVisual();
        const steamPos = new THREE.Vector3(0.36, 1.12, -1.15);
        particles.spawn(steamPos, '☁️', 4, 0.16);
        particles.spawn(steamPos, '🍚', 2, 0.12);
        if (cookerOpen && window.__COMPANION_HUB && window.__COMPANION_HUB.feedRice) {
          window.__COMPANION_HUB.feedRice();
          return;
        }
        showToast(cookerOpen
          ? '♨️ 啪嗒打开电饭煲！热腾腾白米饭香气飘出来，米饭碗已重新盛满 3/3！'
          : '♨️ 盖好小电饭煲保温啦~');
      }

      function interactLamp() {
        if (typeof onCycleMood === 'function') {
          const m = onCycleMood();
          particles.spawn(new THREE.Vector3(0.22, 0.72, -4.93), m && m.key === 'night' ? '🌊' : '✨', 3, 0.12);
          showToast(m?.toast || '已切换房间光影氛围', 1800);
          return m;
        }
        moodIdx = (moodIdx + 1) % MOODS.length;
        const m = MOODS[moodIdx];
        if (colour && colour.material && colour.material.uniforms) {
          colour.material.uniforms.exposureBoost.value = m.boost;
          colour.material.uniforms.hsvSat.value = m.sat;
        }
        particles.spawn(new THREE.Vector3(0.22, 0.72, -4.93), '✨', 3, 0.10);
        showToast(`💡 水波小灯已切换氛围：${m.name}`);
      }

      // Interactive hotspots list for proximity [F] prompt & direct click
      const hotspots = [];
      if (props.bowl) {
        hotspots.push({
          id: 'bowl',
          worldPos: () => props.bowl.wrap.homePos,
          approach: props.bowl.approach,
          reach: 0.98,
          key: 'F',
          label: () => (carried?.id === 'bowl' ? '放回大白米饭碗 🍚' : '端起大白米饭碗 🍚'),
          meshes: bowlWrap.meshes,
          run: () => pickUp('bowl'),
        });
      }
      if (props.pad) {
        hotspots.push({
          id: 'pad',
          worldPos: () => props.pad.wrap.homePos,
          approach: props.pad.approach,
          reach: 0.98,
          key: 'F',
          label: () => (carried?.id === 'pad' ? '放回游戏手柄 🎮' : '拿起游戏手柄 🎮'),
          meshes: padWrap.meshes,
          run: () => pickUp('pad'),
        });
      }
      if (props.plush) {
        hotspots.push({
          id: 'plush',
          worldPos: () => props.plush.wrap.homePos,
          approach: props.plush.approach,
          reach: 0.95,
          key: 'F',
          label: () => (carried?.id === 'plush' ? '放回小鲸鱼玩偶 🐳' : '抱起小鲸鱼玩偶 🐳'),
          meshes: plushWrap.meshes,
          run: () => pickUp('plush'),
        });
      }
      if (cookerAllMeshes.length) {
        hotspots.push({
          id: 'cooker',
          worldPos: () => new THREE.Vector3(0.365, 1.05, -1.15),
          approach: [0.92, 1.15],
          reach: 1.05,
          key: 'F',
          label: () => (cookerOpen ? '盖上电饭煲 ♨️' : '打开电饭煲添大白米饭 ♨️'),
          meshes: cookerAllMeshes,
          run: interactCooker,
        });
      }
      if (lampMeshes.length) {
        hotspots.push({
          id: 'lamp',
          worldPos: () => new THREE.Vector3(0.215, 0.68, -4.93),
          approach: [0.68, 4.45],
          reach: 1.05,
          key: 'F',
          label: () => `切换光影氛围（当前：${typeof getMoodName === 'function' ? getMoodName() : MOODS[moodIdx].name}）💡`,
          meshes: lampMeshes,
          run: interactLamp,
        });
      }

      // Quick one-click fetch (walks smoothly if far, or picks up immediately if close / requested)
      function fetchOrToggle(propId, instant = false) {
        const prop = props[propId];
        if (!prop) return;
        if (carried && carried.id === prop.id) {
          putDown();
          return;
        }
        const wp = prop.wrap.homePos;
        const dist = Math.hypot(walk.pos.x - wp.x, walk.pos.y - (-wp.z));
        if (instant || dist < 1.15) {
          if (dist >= 1.15 && !walk.sitting) {
            walk.pos.set(prop.approach[0], prop.approach[1]);
            walk.charYaw = Math.atan2(wp.x - prop.approach[0], (-wp.z) - prop.approach[1]);
          }
          pickUp(propId);
        } else {
          showToast(`${prop.icon} 小肥鱼哒哒跑去拿「${prop.label}」…`);
          walk.walkTo(prop.approach[0], prop.approach[1], 0.36, () => pickUp(propId));
        }
      }

      // Optional Adult-visitor mode hooks (interact with resident Chibi NPC & room stations)
      let visitorHooks = null;
      function setVisitorHooks(h) {
        visitorHooks = h || null;
      }

      // Find nearest within-reach hotspot
      let activeHotspot = null;
      function findNearestHotspot() {
        let best = null, bestD = 1e9;
        if (visitorHooks && visitorHooks.active) {
          const np = visitorHooks.getNpcWorldPos();
          if (np) {
            const dn = Math.hypot(walk.pos.x - np.x, walk.pos.y - (-np.z));
            if (dn < 1.42) {
              best = {
                id: 'chibi_npc',
                worldPos: () => visitorHooks.getNpcPromptPos(),
                reach: 1.42,
                key: 'F',
                label: () => '逗逗小肥鱼 / 互动 💬',
                run: () => visitorHooks.onInteractNpc(),
              };
              bestD = dn;
            }
          }
          for (const h of hotspots) {
            if (h.id !== 'cooker' && h.id !== 'lamp') continue;
            const wp = h.worldPos();
            const d = Math.hypot(walk.pos.x - wp.x, walk.pos.y - (-wp.z));
            if (d < h.reach && d < bestD) {
              best = h;
              bestD = d;
            }
          }
          return best;
        }
        for (const h of hotspots) {
          const wp = h.worldPos();
          const d = Math.hypot(walk.pos.x - wp.x, walk.pos.y - (-wp.z));
          if (d < h.reach && d < bestD) {
            best = h;
            bestD = d;
          }
        }
        return best;
      }

      function interactPrimary() {
        const near = findNearestHotspot();
        if (near) {
          near.run();
          return true;
        }
        if (visitorHooks && visitorHooks.active) {
          showToast('靠近小肥鱼、电饭煲或水波灯按 F，或直接点小肥鱼 / 饭碗 / 手柄让她表演~');
          return false;
        }
        if (carried) {
          putDown();
          return true;
        }
        showToast('附近没有可交互物品：靠近饭碗、手柄、玩偶或电饭煲按 F，或直接鼠标点击它们~');
        return false;
      }

      // Direct 3D click raycast on any interactive prop/station
      const ray = new THREE.Raycaster();
      const clickMeshes = [];
      const meshToHotspot = new Map();
      for (const h of hotspots) {
        for (const m of h.meshes) {
          clickMeshes.push(m);
          meshToHotspot.set(m, h);
        }
      }
      function handleCanvasClick(clientX, clientY, domEl) {
        const rect = domEl.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        ray.setFromCamera(ndc, camera);
        if (visitorHooks && visitorHooks.active) {
          const npcMeshes = visitorHooks.getNpcMeshes ? visitorHooks.getNpcMeshes() : [];
          if (npcMeshes.length) {
            const npcHits = ray.intersectObjects(npcMeshes, false);
            if (npcHits.length) {
              const np = visitorHooks.getNpcWorldPos();
              const d = Math.hypot(walk.pos.x - np.x, walk.pos.y - (-np.z));
              if (d <= 1.45) {
                if (visitorHooks.onPat && npcHits[0].point.y >= np.y + .04) visitorHooks.onPat();
                else visitorHooks.onInteractNpc();
              } else {
                const bx = np.x, by = -np.z;
                const vx = walk.pos.x - bx, vy = walk.pos.y - by;
                const vl = Math.hypot(vx, vy) || 1;
                const tx = bx + (vx / vl) * 0.88;
                const ty = by + (vy / vl) * 0.88;
                showToast('👗 走过去找小肥鱼玩…');
                walk.walkTo(tx, ty, 0.35, () => visitorHooks.onInteractNpc());
              }
              return true;
            }
          }
        }
        const hits = ray.intersectObjects(clickMeshes, false);
        if (!hits.length) return false;
        const h = meshToHotspot.get(hits[0].object);
        if (!h) return false;
        if (visitorHooks && visitorHooks.active) {
          if (h.id === 'bowl' || h.id === 'pad' || h.id === 'plush') {
            visitorHooks.onCueNpcProp && visitorHooks.onCueNpcProp(h.id);
            return true;
          }
          const wp = h.worldPos();
          const d = Math.hypot(walk.pos.x - wp.x, walk.pos.y - (-wp.z));
          if (d < h.reach + 0.30) {
            h.run();
          } else {
            showToast('👗 走过去操作房间设施…');
            walk.walkTo(h.approach[0], h.approach[1], 0.40, () => h.run());
          }
          return true;
        }
        const wp = h.worldPos();
        const d = Math.hypot(walk.pos.x - wp.x, walk.pos.y - (-wp.z));
        if (d < h.reach + 0.30 || (carried && carried.id === h.id)) {
          h.run();
        } else {
          showToast(`✨ 小肥鱼跑过去交互…`);
          walk.walkTo(h.approach[0], h.approach[1], 0.40, () => h.run());
        }
        return true;
      }

      // Per-frame update: sync carried prop to real-time hand_L/hand_R midpoint, animate cooker lid, TV mini-game, particles & floating 3D prompt
      const _anchorPos = new THREE.Vector3();
      const _anchorQuat = new THREE.Quaternion();
      const _proj = new THREE.Vector3();

      function update(dt, promptEl) {
        // 1. Sync carried prop tightly to Dafeiyu's two animated hands
        if (carried) {
          avatar.getHandsAnchor(_anchorPos, _anchorQuat, {
            forward: carried.holdForward,
            up: carried.holdUp,
          });
          carried.wrap.pivot.position.copy(_anchorPos);
          carried.wrap.pivot.quaternion.copy(_anchorQuat).multiply(carried.holdLocalQuat);
          carried.wrap.pivot.scale.setScalar(carried.holdScale);
        }

        // 2. Smooth rice cooker lid hinge animation
        if (cookerLidWrap) {
          const targetAng = cookerOpen ? 0.85 : 0.0;
          cookerAngle += (targetAng - cookerAngle) * Math.min(1, dt * 8.0);
          cookerLidWrap.pivot.rotation.z = cookerAngle;
        }

        // 3. TV mini-game & floating emoji/steam particles
        tvGame.update(dt);
        particles.update(dt);

        // 4. Floating 3D prompt pill projected over nearest hotspot
        activeHotspot = findNearestHotspot();
        if (promptEl && !window.__MOBILE_MODE) {
          if (activeHotspot) {
            const wp = activeHotspot.worldPos();
            _proj.set(wp.x, wp.y + 0.16, wp.z).project(camera);
            if (_proj.z < 1.0 && Math.abs(_proj.x) < 0.96 && Math.abs(_proj.y) < 0.92) {
              const sx = (_proj.x * 0.5 + 0.5) * window.innerWidth;
              const sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
              promptEl.style.left = `${sx.toFixed(0)}px`;
              promptEl.style.top = `${sy.toFixed(0)}px`;
              promptEl.innerHTML = `<kbd>${activeHotspot.key}</kbd> ${activeHotspot.label()}`;
              promptEl.classList.remove('hide');
            } else {
              promptEl.classList.add('hide');
            }
          } else {
            promptEl.classList.add('hide');
          }
        }
      }

      return {
        props,
        tvGame,
        particles,
        pickUp,
        putDown,
        useCarried,
        fetchOrToggle,
        interactPrimary,
        interactCooker,
        interactLamp,
        handleCanvasClick,
        setVisitorHooks,
        update,
        get carried() { return carried; },
        get activeHotspot() { return activeHotspot; },
        get riceServings() { return riceServings; },
      };
    }

    return { createRoomInteractions };
  };
})();
