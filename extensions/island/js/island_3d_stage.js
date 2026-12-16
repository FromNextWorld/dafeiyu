// V5 Three.js Play Banana 3 Island Stage:
//   - Zero CDN & Zero .glb preloading (reuses local vendor/three-bundle.js)
//   - Subdivided 320x180 terrain displaced by island_3d_depth.webp
//   - GLSL normal-map dynamic relighting (cursor 3D warm point light, day/sunset/night presets, animated sea ripples)
//   - Camera-projected 3D world-space pins + damped desktop/mobile orbit, pan, and zoom
(function () {
  'use strict';

  const THREE = window.__t667u_req('vendor/three/three.module.js');

  const PLANE_W = 16.0;
  const PLANE_H = 9.0;
  const MESH_W = 19.6;
  const MESH_H = 11.025;
  const SEG_X = 480;
  const SEG_Y = 270;
  const DEPTH_SCALE = 1.12;

  const VERTEX_SHADER = `
    uniform sampler2D uDepthMap;
    uniform float uDepthScale;
    uniform vec2 uPlaneSize;

    varying vec2 vUv;
    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSkirt;

    void main() {
      vec2 baseUv = vec2(position.x / uPlaneSize.x + 0.5, position.y / uPlaneSize.y + 0.5);
      vUv = clamp(baseUv, vec2(0.002), vec2(0.998));

      float hx = uPlaneSize.x * 0.5;
      float hy = uPlaneSize.y * 0.5;
      float sx = smoothstep(-hx, -hx + 0.24, position.x) * (1.0 - smoothstep(hx - 0.24, hx, position.x));
      float sy = smoothstep(-hy, -hy + 0.18, position.y) * (1.0 - smoothstep(hy - 0.18, hy, position.y));
      float skirt = clamp(sx * sy, 0.0, 1.0);
      vSkirt = skirt;

      float depthSample = texture2D(uDepthMap, vUv).r * skirt;
      vDepth = depthSample;

      vec3 displaced = vec3(position.x, position.y, position.z + depthSample * uDepthScale);
      vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
      vWorldPos = worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const FRAGMENT_SHADER = `
    uniform sampler2D uColorMap;
    uniform sampler2D uNormalMap;
    uniform float uTime;
    uniform float uDayWeight;
    uniform float uSunsetWeight;
    uniform float uNightWeight;
    uniform vec3 uCursorLightPos;
    uniform float uCursorLightStrength;
    uniform vec2 uMeshHalfSize;

    varying vec2 vUv;
    varying vec3 vWorldPos;
    varying float vDepth;
    varying float vSkirt;

    void main() {
      vec3 albedo = texture2D(uColorMap, vUv).rgb;
      vec3 nMap = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
      nMap.z = max(nMap.z, 0.14);
      nMap = normalize(nMap);

      // Calm coastal sea detection (low depth + oceanic blue tint)
      float lowTerrain = 1.0 - smoothstep(0.015, 0.10, vDepth);
      float blueLead = smoothstep(-0.01, 0.13, albedo.b - albedo.r * 0.78);
      float waterMask = clamp(lowTerrain * (0.42 + 0.58 * blueLead), 0.0, 1.0);
      float landMask = 1.0 - waterMask;

      // Animated dual-sine ocean ripple perturbation
      float waveA = sin(vWorldPos.x * 5.6 + uTime * 1.55 + sin(vWorldPos.y * 3.1 + uTime * 0.8));
      float waveB = cos(vWorldPos.y * 7.2 - uTime * 1.25 + cos(vWorldPos.x * 2.6 - uTime * 0.6));
      vec3 waterRippleN = vec3(waveA * 0.11, waveB * 0.10, 0.0);
      vec3 N = normalize(nMap + waterRippleN * waterMask);

      vec3 V = normalize(cameraPosition - vWorldPos);

      // 1) Daylight preset: bright sea-salt directional sun + crisp azure skylight bounce
      vec3 sunDayDir = normalize(vec3(-0.36, 0.44, 0.82));
      float diffDay = max(dot(N, sunDayDir), 0.0);
      vec3 hDay = normalize(sunDayDir + V);
      float specDay = pow(max(dot(N, hDay), 0.0), 42.0) * (0.14 + 0.65 * waterMask);
      vec3 dayLight = vec3(0.58, 0.64, 0.72) + vec3(0.62, 0.60, 0.55) * diffDay;
      vec3 dayLit = albedo * dayLight + vec3(1.0, 0.98, 0.92) * specDay;

      // 2) Sunset preset: low-angle warm coral-gold directional sun raking west cottage roofs
      vec3 sunSunsetDir = normalize(vec3(-0.84, 0.16, 0.52));
      float diffSunset = max(dot(N, sunSunsetDir), 0.0);
      vec3 hSunset = normalize(sunSunsetDir + V);
      float specSunset = pow(max(dot(N, hSunset), 0.0), 30.0) * (0.22 + 0.85 * waterMask);
      vec3 sunsetAmb = mix(vec3(0.36, 0.25, 0.34), vec3(0.55, 0.34, 0.28), smoothstep(-0.3, 0.6, N.y));
      vec3 sunsetKey = vec3(1.18, 0.64, 0.36) * diffSunset;
      vec3 sunsetLit = albedo * (sunsetAmb + sunsetKey) + vec3(1.0, 0.66, 0.34) * specSunset * 0.55;

      // 3) Night preset: deep twilight moonlight + crisp golden glowing cottage windows & central plaza rice lantern
      vec3 moonDir = normalize(vec3(0.52, 0.48, 0.70));
      float diffNight = max(dot(N, moonDir), 0.0);
      vec3 hNight = normalize(moonDir + V);
      float specNight = pow(max(dot(N, hNight), 0.0), 54.0) * (0.10 + 0.78 * waterMask);
      vec3 nightAmb = vec3(0.055, 0.095, 0.21);
      vec3 nightMoon = vec3(0.18, 0.30, 0.56) * diffNight;

      // Identify warm cottage walls/windows & central Dafeiyu rice bowl fountain glow
      float warmTone = smoothstep(0.08, 0.26, albedo.r - albedo.b * 0.72) * smoothstep(0.45, 0.85, albedo.r);
      float plazaGlow = exp(-dot(vWorldPos.xy * vec2(1.15, 1.35), vWorldPos.xy * vec2(1.15, 1.35))) * (0.35 + 0.65 * vDepth);
      float windowGlow = landMask * warmTone * smoothstep(0.06, 0.22, vDepth) * 0.52;
      vec3 nightEmissive = vec3(1.0, 0.74, 0.34) * (windowGlow + plazaGlow * 0.36);
      vec3 nightLit = albedo * (nightAmb + nightMoon) + vec3(0.55, 0.78, 1.0) * specNight * 0.48 + nightEmissive;

      vec3 baseLit = dayLit * uDayWeight + sunsetLit * uSunsetWeight + nightLit * uNightWeight;

      // 4) Real-time cursor/touch 3D warm point spotlight matching true surface normals
      vec3 Lvec = uCursorLightPos - vWorldPos;
      float Ldist = length(Lvec);
      vec3 Ldir = Lvec / max(Ldist, 0.001);
      float atten = exp(-Ldist * Ldist * 0.42);
      float diffPt = max(dot(N, Ldir), 0.0);
      vec3 Hpt = normalize(Ldir + V);
      float specPt = pow(max(dot(N, Hpt), 0.0), 30.0) * (0.28 + 0.55 * waterMask);
      float ptBoost = mix(0.65, 2.05, uNightWeight) * uCursorLightStrength;
      vec3 pointContrib = (albedo * vec3(1.10, 0.86, 0.56) * diffPt + vec3(1.0, 0.88, 0.62) * specPt * 0.45) * atten * ptBoost;

      vec3 col = baseLit + pointContrib;

      // Subtle atmospheric blend on outer skirt border so horizon & sea edges blend softly
      float edgeFadeX = 1.0 - smoothstep(uMeshHalfSize.x - 0.95, uMeshHalfSize.x, abs(vWorldPos.x));
      float edgeFadeY = 1.0 - smoothstep(uMeshHalfSize.y - 0.65, uMeshHalfSize.y, abs(vWorldPos.y));
      float borderMask = clamp(edgeFadeX * edgeFadeY, 0.0, 1.0);
      vec3 horizonCol = mix(vec3(0.55, 0.80, 0.95), vec3(0.76, 0.56, 0.62), uSunsetWeight)
        * (1.0 - uNightWeight) + vec3(0.08, 0.14, 0.26) * uNightWeight;
      col = mix(horizonCol, col, mix(0.68, 1.0, borderMask));

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  function buildStageController() {
    let canvasEl = null;
    let stageEl = null;
    let renderer = null;
    let scene = null;
    let camera = null;
    let mesh = null;
    let material = null;
    let geometry = null;
    let raycaster = null;
    let hitPlane = null;

    let colorTex = null;
    let depthTex = null;
    let normalTex = null;

    // CPU bilinear depth sampler (populated when island_3d_depth.webp finishes loading)
    let depthGrid = null;
    let depthGridW = 0;
    let depthGridH = 0;

    let rafId = 0;
    let startTime = performance.now();
    let ready = false;
    let initialized = false;
    let active = false;
    let paused = true;
    let lightingMode = 'day'; // 'day' | 'sunset' | 'night'

    const lightWeights = {
      day: 1,
      sunset: 0,
      night: 0,
      tDay: 1,
      tSunset: 0,
      tNight: 0,
    };

    const camState = {
      isMobileLayout: false,
      yaw: 0,
      pitch: 0,
      zoom: 1.0,
      panX: 0,
      panY: 0,
      targetYaw: 0,
      targetPitch: 0,
      targetZoom: 1.0,
      targetPanX: 0,
      targetPanY: 0,
      hoverNx: 0,
      hoverNy: 0,
      cursorWorld: new THREE.Vector3(0, 0, 1.65),
      targetCursorWorld: new THREE.Vector3(0, 0, 1.65),
      cursorStrength: 0.72,
      targetCursorStrength: 0.72,
      maxOrbitYawDeg: 16.0,
      maxOrbitPitchDeg: 10.0,
    };

    const dragState = {
      activePointers: new Map(),
      dragging: false,
      startX: 0,
      startY: 0,
      startYaw: 0,
      startPitch: 0,
      startPanX: 0,
      travel: 0,
      pinchDistStart: 0,
      pinchZoomStart: 1.0,
      suppressPinClickUntil: 0,
    };

    let landmarks = [];
    const pinPositions = {};
    const tmpVec = new THREE.Vector3();
    const tmpNdc = new THREE.Vector2();
    const tmpRayHit = new THREE.Vector3();

    function clamp(v, lo, hi) {
      return Math.max(lo, Math.min(hi, v));
    }

    function buildDepthGridFromImage(img) {
      const gw = 384;
      const gh = 216;
      const c = document.createElement('canvas');
      c.width = gw;
      c.height = gh;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, gw, gh);
      const data = ctx.getImageData(0, 0, gw, gh).data;
      const buf = new Float32Array(gw * gh);
      for (let i = 0; i < gw * gh; i++) {
        buf[i] = data[i * 4] / 255.0;
      }
      depthGrid = buf;
      depthGridW = gw;
      depthGridH = gh;
    }

    function sampleDepthAt(u, vTopDown) {
      if (!depthGrid || !depthGridW || !depthGridH) return 0.25;
      const x = clamp(u, 0, 1) * (depthGridW - 1);
      const y = clamp(vTopDown, 0, 1) * (depthGridH - 1);
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = Math.min(depthGridW - 1, x0 + 1);
      const y1 = Math.min(depthGridH - 1, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      const a = depthGrid[y0 * depthGridW + x0];
      const b = depthGrid[y0 * depthGridW + x1];
      const c0 = depthGrid[y1 * depthGridW + x0];
      const d = depthGrid[y1 * depthGridW + x1];
      return (a * (1 - fx) + b * fx) * (1 - fy) + (c0 * (1 - fx) + d * fx) * fy;
    }

    function computeCameraPose() {
      const vw = stageEl ? stageEl.clientWidth || window.innerWidth : window.innerWidth;
      const vh = stageEl ? stageEl.clientHeight || window.innerHeight : window.innerHeight;
      const aspect = vw / Math.max(1, vh);
      camState.isMobileLayout = vw <= 760 || aspect < 1.1;

      const baseDist = camState.isMobileLayout ? 9.5 : 10.75;
      const dist = baseDist / clamp(camState.zoom, 0.85, 1.32);

      // Combine subtle desktop hover look with explicit orbit yaw/pitch
      const hoverYaw = camState.isMobileLayout ? 0 : camState.hoverNx * 3.2;
      const hoverPitch = camState.isMobileLayout ? 0 : -camState.hoverNy * 2.2;
      const yawRad = THREE.MathUtils.degToRad(clamp(camState.yaw + hoverYaw, -18, 18));
      const pitchRad = THREE.MathUtils.degToRad(clamp(camState.pitch + hoverPitch, -12, 12));

      const maxPan = camState.isMobileLayout ? 5.2 : 0.8;
      const tx = clamp(camState.panX, -maxPan, maxPan);
      const ty = clamp(camState.panY, -0.7, 0.7);
      const tz = 0.36;

      const cx = tx + dist * Math.sin(yawRad) * Math.cos(pitchRad);
      const cy = ty - dist * Math.sin(pitchRad);
      const cz = tz + dist * Math.cos(yawRad) * Math.cos(pitchRad);

      camera.position.set(cx, cy, cz);
      camera.lookAt(tx, ty, tz);
      camera.updateMatrixWorld();
    }

    function updateCursorLightFromClient(clientX, clientY) {
      if (!canvasEl || !camera || !raycaster) return;
      const rect = canvasEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      tmpNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(tmpNdc, camera);
      if (raycaster.ray.intersectPlane(hitPlane, tmpRayHit)) {
        const wx = clamp(tmpRayHit.x, -PLANE_W * 0.5, PLANE_W * 0.5);
        const wy = clamp(tmpRayHit.y, -PLANE_H * 0.5, PLANE_H * 0.5);
        const u = wx / PLANE_W + 0.5;
        const vTop = 0.5 - wy / PLANE_H;
        const h = sampleDepthAt(u, vTop) * DEPTH_SCALE;
        camState.targetCursorWorld.set(wx, wy, h + 1.15);
      }
    }

    function updateProjectedPins() {
      if (!camera || !stageEl || !landmarks.length) return;
      const vw = stageEl.clientWidth || window.innerWidth;
      const vh = stageEl.clientHeight || window.innerHeight;
      for (const lm of landmarks) {
        const el = lm.el || document.getElementById(lm.id);
        if (!el) continue;
        const baseH = sampleDepthAt(lm.u, lm.v);
        // Sample slight local neighborhood so pins rest atop roof peaks cleanly
        const localMax = Math.max(
          baseH,
          sampleDepthAt(lm.u - 0.01, lm.v),
          sampleDepthAt(lm.u + 0.01, lm.v),
          sampleDepthAt(lm.u, lm.v - 0.01)
        );
        const wx = (lm.u - 0.5) * PLANE_W;
        const wy = (0.5 - lm.v) * PLANE_H;
        const wz = (0.55 * baseH + 0.45 * localMax) * DEPTH_SCALE + (lm.lift ?? 0.16);

        tmpVec.set(wx, wy, wz).project(camera);
        const sx = (tmpVec.x * 0.5 + 0.5) * vw;
        const sy = (-tmpVec.y * 0.5 + 0.5) * vh;
        const inFront = tmpVec.z >= -1 && tmpVec.z <= 1;
        const inBounds = inFront && sx >= -70 && sx <= vw + 70 && sy >= -40 && sy <= vh + 40;

        el.style.left = `${sx.toFixed(1)}px`;
        el.style.top = `${sy.toFixed(1)}px`;
        el.style.opacity = inBounds ? '1' : '0';
        el.style.pointerEvents = inBounds ? 'auto' : 'none';

        pinPositions[lm.id] = {
          x: Math.round(sx * 10) / 10,
          y: Math.round(sy * 10) / 10,
          worldZ: Math.round(wz * 1000) / 1000,
          visible: inBounds,
        };
      }
    }

    function handleResize() {
      if (!renderer || !camera || !stageEl) return;
      const vw = Math.max(1, stageEl.clientWidth || window.innerWidth);
      const vh = Math.max(1, stageEl.clientHeight || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(vw, vh, false);
      camera.aspect = vw / vh;
      camera.updateProjectionMatrix();
      computeCameraPose();
      updateProjectedPins();
    }

    function bindInteractions() {
      if (!stageEl || stageEl.__isl3dBound) return;
      stageEl.__isl3dBound = true;

      stageEl.addEventListener('pointerdown', (e) => {
        if (!active) return;
        if (e.target.closest('#islSkyHud') || e.target.closest('#islLightSwitch') || e.target.closest('#islMapPins')) {
          return;
        }
        dragState.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try { stageEl.setPointerCapture(e.pointerId); } catch {}

        if (dragState.activePointers.size === 1) {
          dragState.dragging = true;
          dragState.startX = e.clientX;
          dragState.startY = e.clientY;
          dragState.startYaw = camState.targetYaw;
          dragState.startPitch = camState.targetPitch;
          dragState.startPanX = camState.targetPanX;
          dragState.travel = 0;
        } else if (dragState.activePointers.size === 2) {
          const pts = Array.from(dragState.activePointers.values());
          dragState.pinchDistStart = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
          dragState.pinchZoomStart = camState.targetZoom;
        }
        updateCursorLightFromClient(e.clientX, e.clientY);
        camState.targetCursorStrength = 1.0;
      });

      stageEl.addEventListener('pointermove', (e) => {
        if (!active) return;
        const vw = stageEl.clientWidth || window.innerWidth;
        const vh = stageEl.clientHeight || window.innerHeight;
        camState.hoverNx = clamp((e.clientX / vw - 0.5) * 2, -1, 1);
        camState.hoverNy = clamp((e.clientY / vh - 0.5) * 2, -1, 1);
        updateCursorLightFromClient(e.clientX, e.clientY);
        camState.targetCursorStrength = 1.0;

        if (dragState.activePointers.has(e.pointerId)) {
          dragState.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        if (dragState.activePointers.size === 2) {
          const pts = Array.from(dragState.activePointers.values());
          const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (d > 4 && dragState.pinchDistStart > 4) {
            camState.targetZoom = clamp(dragState.pinchZoomStart * (d / dragState.pinchDistStart), 0.85, 1.32);
          }
          dragState.travel = Math.max(dragState.travel, 12);
          return;
        }

        if (!dragState.dragging) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        dragState.travel = Math.max(dragState.travel, Math.hypot(dx, dy));

        if (camState.isMobileLayout) {
          // Single-finger horizontal pan + 3D orbit tilt across full island bay
          const panDelta = -(dx / Math.max(1, vw)) * 9.5;
          camState.targetPanX = clamp(dragState.startPanX + panDelta, -5.2, 5.2);
          camState.targetYaw = clamp(dragState.startYaw + (dx / Math.max(1, vw)) * 18.0, -camState.maxOrbitYawDeg, camState.maxOrbitYawDeg);
          camState.targetPitch = clamp(dragState.startPitch + (dy / Math.max(1, vh)) * 16.0, -camState.maxOrbitPitchDeg, camState.maxOrbitPitchDeg);
        } else {
          // Desktop left-drag smooth 3D orbital tilt (+/-16 deg yaw, +/-10 deg pitch)
          camState.targetYaw = clamp(dragState.startYaw - (dx / Math.max(1, vw)) * 34.0, -camState.maxOrbitYawDeg, camState.maxOrbitYawDeg);
          camState.targetPitch = clamp(dragState.startPitch + (dy / Math.max(1, vh)) * 24.0, -camState.maxOrbitPitchDeg, camState.maxOrbitPitchDeg);
        }

        if (dragState.travel > 12) {
          document.getElementById('islDragHint')?.classList.add('faded');
        }
      });

      const endPointer = (e) => {
        dragState.activePointers.delete(e.pointerId);
        if (dragState.activePointers.size < 2) {
          dragState.pinchDistStart = 0;
        }
        if (dragState.dragging && dragState.activePointers.size === 0) {
          if (dragState.travel > 6) {
            dragState.suppressPinClickUntil = Date.now() + 260;
          }
          dragState.dragging = false;
        }
      };
      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);

      stageEl.addEventListener('wheel', (e) => {
        if (!active) return;
        if (e.target.closest('#islandModalBackdrop')) return;
        e.preventDefault();
        const delta = -Math.sign(e.deltaY) * 0.08;
        camState.targetZoom = clamp(camState.targetZoom + delta, 0.85, 1.32);
      }, { passive: false });

      stageEl.addEventListener('mouseleave', () => {
        if (!camState.isMobileLayout) {
          camState.hoverNx = 0;
          camState.hoverNy = 0;
          camState.targetCursorStrength = 0.55;
        }
      });

      window.addEventListener('resize', () => {
        if (active) handleResize();
      });
    }

    function renderStep(now) {
      if (paused || !active) {
        rafId = 0;
        return;
      }
      const elapsed = (now - startTime) * 0.001;

      camState.yaw += (camState.targetYaw - camState.yaw) * 0.14;
      camState.pitch += (camState.targetPitch - camState.pitch) * 0.14;
      camState.zoom += (camState.targetZoom - camState.zoom) * 0.16;
      camState.panX += (camState.targetPanX - camState.panX) * 0.16;
      camState.panY += (camState.targetPanY - camState.panY) * 0.16;
      camState.cursorWorld.lerp(camState.targetCursorWorld, 0.2);
      camState.cursorStrength += (camState.targetCursorStrength - camState.cursorStrength) * 0.12;

      lightWeights.day += (lightWeights.tDay - lightWeights.day) * 0.12;
      lightWeights.sunset += (lightWeights.tSunset - lightWeights.sunset) * 0.12;
      lightWeights.night += (lightWeights.tNight - lightWeights.night) * 0.12;

      if (material) {
        material.uniforms.uTime.value = elapsed;
        material.uniforms.uDayWeight.value = lightWeights.day;
        material.uniforms.uSunsetWeight.value = lightWeights.sunset;
        material.uniforms.uNightWeight.value = lightWeights.night;
        material.uniforms.uCursorLightPos.value.copy(camState.cursorWorld);
        material.uniforms.uCursorLightStrength.value = camState.cursorStrength;
      }

      computeCameraPose();
      updateProjectedPins();
      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }

      rafId = requestAnimationFrame(renderStep);
    }

    function setLightingMode(mode) {
      const m = mode === 'sunset' || mode === 'night' ? mode : 'day';
      lightingMode = m;
      lightWeights.tDay = m === 'day' ? 1 : 0;
      lightWeights.tSunset = m === 'sunset' ? 1 : 0;
      lightWeights.tNight = m === 'night' ? 1 : 0;
    }

    function resetCamera() {
      camState.targetYaw = 0;
      camState.targetPitch = 0;
      camState.targetZoom = 1.0;
      camState.targetPanX = 0;
      camState.targetPanY = 0;
    }

    function pause() {
      paused = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function resume() {
      if (!active || !initialized) return;
      if (!paused && rafId) return;
      paused = false;
      handleResize();
      rafId = requestAnimationFrame(renderStep);
    }

    function setLandmarks(list) {
      landmarks = Array.isArray(list) ? list.slice() : [];
      if (active && initialized) {
        updateProjectedPins();
      }
    }

    function loadTexturePromise(loader, url, colorSpace) {
      return new Promise((resolve, reject) => {
        loader.load(
          url,
          (tex) => {
            tex.colorSpace = colorSpace;
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.generateMipmaps = false;
            resolve(tex);
          },
          undefined,
          (err) => reject(err || new Error(`Failed to load ${url}`))
        );
      });
    }

    async function init(opts) {
      canvasEl = opts.canvasEl;
      stageEl = opts.stageEl;
      if (!canvasEl || !stageEl) return false;
      if (initialized) {
        active = true;
        resume();
        return true;
      }

      const version = opts.assetVersion || 'v5';
      const basePath = opts.assetBase || './assets/island/';
      const loader = new THREE.TextureLoader();

      const [cTex, dTex, nTex] = await Promise.all([
        loadTexturePromise(loader, `${basePath}island_3d_color.webp?v=${version}`, THREE.SRGBColorSpace),
        loadTexturePromise(loader, `${basePath}island_3d_depth.webp?v=${version}`, THREE.NoColorSpace),
        loadTexturePromise(loader, `${basePath}island_3d_normal.webp?v=${version}`, THREE.NoColorSpace),
      ]);

      colorTex = cTex;
      depthTex = dTex;
      normalTex = nTex;
      if (dTex.image) {
        buildDepthGridFromImage(dTex.image);
      }

      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.03;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x9ad3f4);

      const vw = Math.max(1, stageEl.clientWidth || window.innerWidth);
      const vh = Math.max(1, stageEl.clientHeight || window.innerHeight);
      camera = new THREE.PerspectiveCamera(38, vw / vh, 0.1, 100);
      raycaster = new THREE.Raycaster();
      hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.35);

      geometry = new THREE.PlaneGeometry(MESH_W, MESH_H, SEG_X, SEG_Y);
      material = new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms: {
          uColorMap: { value: colorTex },
          uDepthMap: { value: depthTex },
          uNormalMap: { value: normalTex },
          uDepthScale: { value: DEPTH_SCALE },
          uPlaneSize: { value: new THREE.Vector2(PLANE_W, PLANE_H) },
          uMeshHalfSize: { value: new THREE.Vector2(MESH_W * 0.5, MESH_H * 0.5) },
          uTime: { value: 0 },
          uDayWeight: { value: 1 },
          uSunsetWeight: { value: 0 },
          uNightWeight: { value: 0 },
          uCursorLightPos: { value: new THREE.Vector3(0, 0, 1.6) },
          uCursorLightStrength: { value: 0.72 },
        },
      });

      mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);

      bindInteractions();
      initialized = true;
      ready = true;
      active = true;
      handleResize();
      resume();
      return true;
    }

    function dispose() {
      pause();
      active = false;
      ready = false;
      initialized = false;
      geometry?.dispose?.();
      material?.dispose?.();
      colorTex?.dispose?.();
      depthTex?.dispose?.();
      normalTex?.dispose?.();
      renderer?.dispose?.();
      renderer = null;
      scene = null;
      camera = null;
      mesh = null;
      material = null;
      geometry = null;
    }

    return {
      init,
      pause,
      resume,
      dispose,
      setLightingMode,
      setLandmarks,
      resetCamera,
      shouldSuppressPinClick: () => Date.now() < dragState.suppressPinClickUntil,
      isActive: () => active,
      getState: () => ({
        ready,
        active,
        paused,
        yaw: Math.round(camState.yaw * 100) / 100,
        pitch: Math.round(camState.pitch * 100) / 100,
        zoom: Math.round(camState.zoom * 1000) / 1000,
        panX: Math.round(camState.panX * 100) / 100,
        lightingMode,
        cursorWorld: [
          Math.round(camState.cursorWorld.x * 100) / 100,
          Math.round(camState.cursorWorld.y * 100) / 100,
          Math.round(camState.cursorWorld.z * 100) / 100,
        ],
        pinPositions: JSON.parse(JSON.stringify(pinPositions)),
        glbCountOnIsland: 0,
      }),
    };
  }

  const stage = buildStageController();
  window.__ISLAND_3D_STAGE = stage;

  if (!Object.prototype.hasOwnProperty.call(window, '__island3dState')) {
    Object.defineProperty(window, '__island3dState', {
      configurable: true,
      get: () => stage.getState(),
    });
  }
})();
