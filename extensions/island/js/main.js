// Sea Salt Cottage x Smol Chibi Dafeiyu v9 — Interactive 3D Sandbox
// Features:
//  1) 0.66 m Smol Chibi Dafeiyu v9 (41 bones, 12 animations: idle/walk/run/jump/sit/wave/think/dance/stretch/sleep/hold_eat/hold_pad)
//  2) Real 3D Jumping (Space) with climbable furniture platforms (B01 round nest, B04 low table, B05-03 game cushion)
//  3) Real 3D Room Interactions (F or direct 3D click): Rice Bowl (E01) eating & Rice Cooker (C06) refilling,
//     Game Controller (D04_A) + Live Wall TV Mini-Game (D02), Whale Plushie (E04), Mood Nightlight (E09), Dual Seats (E)
//  4) Seamless South wall & baseboard door removal + Living animated ocean waves outside the North panoramic window
(function () {
  'use strict';
  const THREE = window.__t667u_req('vendor/three/three.module.js');
  const { GLTFLoader } = window.__t667u_req('vendor/three/addons/loaders/GLTFLoader.js');
  const { OrbitControls } = window.__t667u_req('vendor/three/addons/controls/OrbitControls.js');
  const { createColourPass } = window.__t667u_req('js/colour.js');
  const { createExterior } = window.__t667u_req('js/exterior.js');
  const { WalkControls } = window.__t667u_req('js/walk.js');
  const { buildFurShells } = window.__t667u_req('js/fur.js');
  const { createDafeiyuAvatar, shadePearlD } = window.__t667u_req('js/character.js');
  const { createRoomInteractions } = window.__t667u_req('js/interactions.js');
  const { createAdultVisitorAvatar, createResidentChibiNPC, ADULT_FACEPLATES } = window.__t667u_req('js/visitor_adult.js');
  const { createRoomFX } = window.__t667u_req('js/room_fx.js');
  const { createHouseDecor3D } = window.__t667u_req('js/house_decor_3d.js');

  const A = './assets/';
  const Q = new URLSearchParams(location.search);
  const START_VISITOR = !(Q.get('visitor') === 'chibi' || Q.get('visitor') === '0' || Q.get('role') === 'chibi');
  const MOBILE_MODE = !(Q.get('mobile') === '0' || Q.get('mobile') === 'false' || Q.get('hd') === '1');
  window.__MOBILE_MODE = MOBILE_MODE;
  if (MOBILE_MODE) document.body.classList.add('mobile-mode');
  const TEST = Q.has('test');
  const CLEAN = Q.has('clean');
  const MANUAL_STEP = Q.has('manualStep');
  if (CLEAN) {
    document.body.classList.add('clean');
    if (Q.get('keepPrompt') === '1') document.body.classList.add('keep-prompt');
  }
  const DBG = { value: { albedo: 1, light: 2, uv: 3, rawuv: 4 }[Q.get('dbg')] || 0 };
  const LIGHT_GAIN = { value: 1.0 };
  const $ = (id) => document.getElementById(id);
  const status = (t) => { const e = $('loadtxt'); if (e) e.textContent = t; };
  function fail(msg, detail) {
    const e = $('loadtxt');
    if (e) { e.innerHTML = msg; e.style.maxWidth = '640px'; e.style.textAlign = 'center'; e.style.lineHeight = '1.7'; }
    const b = $('loadbarwrap'); if (b) b.style.display = 'none';
    window.__T665U_ERROR = String(detail || msg);
  }

  let toastTimer = null;
  function showToast(msg, ms = 3200) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hide');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hide'), ms);
  }

  const LEVELS = {
    high: { label: '高', halfAlbedo: false, halfLight: false, shells: 12, msaa: 4, ratio: 1.5 },
    mid: { label: '中', halfAlbedo: true, halfLight: false, shells: 8, msaa: 4, ratio: 1.0 },
    low: { label: '低', halfAlbedo: true, halfLight: true, shells: 5, msaa: 0, ratio: 0.85 },
    mobile: { label: '高清流畅', halfAlbedo: true, halfLight: true, shells: 0, msaa: 4, ratio: 2.0 },
  };
  function pickQuality() {
    if (MOBILE_MODE) return { level: 'mobile', auto: false };
    const q = Q.get('q');
    if (LEVELS[q]) return { level: q, auto: false };
    const mem = navigator.deviceMemory || 8;
    if (mem <= 4) return { level: 'mid', auto: true };
    return { level: 'high', auto: true };
  }
  const QUAL = pickQuality();
  const LV = LEVELS[QUAL.level];

  let bootPromise = null;
  window.__BOOT_ROAM_ENGINE = function bootRoamEngine() {
    if (window.__ROAM) {
      window.__ROAM.resumeRender?.();
      return Promise.resolve(window.__ROAM);
    }
    if (bootPromise) return bootPromise;
    bootPromise = (async () => {
      $('loading') && $('loading').classList.remove('hide');
      const canvas = $('c');
  const PRESERVE_BUF = !MOBILE_MODE || MANUAL_STEP || TEST;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: PRESERVE_BUF });
  } catch (e) {
    fail('这个浏览器/显卡打不开 WebGL2，房间显示不了。<br>请用最新版 <b>Chrome</b> 或 <b>Edge</b> 打开。', e);
    throw e;
  }
  let pixelRatio = (TEST || CLEAN || MANUAL_STEP)
    ? 1
    : (MOBILE_MODE
      ? Math.max(1.0, Math.min(window.devicePixelRatio || 1, 2.0))
      : Math.max(0.5, Math.min(window.devicePixelRatio || 1, LV.ratio)));
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.03, 9000);
  let hdr = null;
  let roomFx = null;

  const state = {
    fur: !MOBILE_MODE && Q.get('fur') !== '0',
    halo: !MOBILE_MODE && Q.get('halo') !== '0',
    labels: !TEST,
    mode: 'third',
    frame: 0,
    quality: QUAL.level,
    shells: MOBILE_MODE ? 0 : +(Q.get('shells') || LV.shells),
    view: null,
    viewAt: null,
  };

  const gl = renderer.getContext();
  const FLOAT_RT = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

  function sizeTo(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (hdr) hdr.dispose();
    hdr = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: LV.msaa, depthBuffer: true });
    if (roomFx) roomFx.setSize(s.x, s.y);
  }

  const PROBE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGM4kWIk8v////8AFIsFb4Hddd4AAAAASUVORK5CYII=';
  function b64bytes(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function readBack(source) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const px = new Uint8Array(8);
    gl.readPixels(0, 0, 2, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
    renderer.resetState();
    return Array.from(px.slice(0, 4));
  }
  const okPx = (p) => Math.abs(p[0] - 200) <= 3 && Math.abs(p[1] - 100) <= 3 && Math.abs(p[2] - 50) <= 3 && Math.abs(p[3] - 20) <= 2;
  async function probeDecode() {
    const forced = Q.get('decode');
    const blob = new Blob([b64bytes(PROBE_PNG)], { type: 'image/png' });
    const res = { bitmap: null, img: null };
    try {
      const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      res.bitmap = readBack(bmp); bmp.close && bmp.close();
    } catch (e) { res.bitmap = String(e); }
    try {
      const url = URL.createObjectURL(blob);
      const img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url);
      res.img = readBack(img);
    } catch (e) { res.img = String(e); }
    let mode = 'bitmap';
    if (forced === 'img' || forced === 'bitmap') mode = forced;
    else if (!(Array.isArray(res.bitmap) && okPx(res.bitmap))) mode = (Array.isArray(res.img) && okPx(res.img)) ? 'img' : 'bitmap';
    res.mode = mode;
    res.ok = Array.isArray(res[mode]) && okPx(res[mode]);
    return res;
  }

  const manager = new THREE.LoadingManager();
  const loadProgress = { itemsLoaded: 0, itemsTotal: 1, adultFrac: (!MOBILE_MODE && START_VISITOR) ? 0 : 1 };
  function refreshLoadProgress() {
    const itemFrac = loadProgress.itemsTotal > 0 ? Math.min(1, loadProgress.itemsLoaded / loadProgress.itemsTotal) : 0;
    const combined = (!MOBILE_MODE && START_VISITOR) ? (itemFrac * 0.72 + loadProgress.adultFrac * 0.28) : itemFrac;
    const pct = Math.min(99, Math.max(2, Math.round(combined * 100)));
    status(MOBILE_MODE
      ? `极速载入海盐小屋与小肥鱼… ${pct}% (${loadProgress.itemsLoaded}/${loadProgress.itemsTotal})`
      : `并行载入海盐小屋、小肥鱼与成年大肥鱼… ${pct}% (${loadProgress.itemsLoaded}/${loadProgress.itemsTotal})`);
    const b = $('loadbar'); if (b) b.style.width = pct + '%';
  }
  manager.onProgress = (url, loaded, total) => {
    loadProgress.itemsLoaded = loaded;
    loadProgress.itemsTotal = Math.max(1, total);
    refreshLoadProgress();
  };
  const ibl = new THREE.ImageBitmapLoader(manager);
  ibl.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const standaloneIbl = new THREE.ImageBitmapLoader();
  standaloneIbl.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  let DECODE = { mode: 'bitmap' };

  async function loadImageElement(url, trackManager = true) {
    if (trackManager) manager.itemStart(url);
    try {
      const blob = await (await fetch(url)).blob();
      const u = URL.createObjectURL(blob);
      const img = new Image(); img.src = u; await img.decode();
      URL.revokeObjectURL(u);
      return img;
    } finally { if (trackManager) manager.itemEnd(url); }
  }
  async function loadTex(file, { srgb = false, mips = false, standalone = false } = {}) {
    const src = DECODE.mode === 'img'
      ? await loadImageElement(A + file, !standalone)
      : await (standalone ? standaloneIbl : ibl).loadAsync(A + file);
    const t = new THREE.Texture(src);
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = mips;
    t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = mips ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  }

  if (!window.__getMeshoptDecoder) {
    let _meshoptP = null;
    window.__getMeshoptDecoder = function () {
      if (!_meshoptP) {
        const modUrl = new URL('./vendor/three/addons/libs/meshopt_decoder.module.js?v=m3', document.baseURI).href;
        _meshoptP = import(modUrl).then(async (m) => {
          const dec = m.MeshoptDecoder;
          if (dec && dec.ready) await dec.ready;
          return dec;
        });
      }
      return _meshoptP;
    };
  }

  const bakedVS = /* glsl */`
    centroid out vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const bakedFS = /* glsl */`
    precision highp float;
    centroid in vec2 vUv;
    out vec4 outColor;
    uniform sampler2D albedoMap, lightMap, emitMap;
    uniform float rgbmM, emitM, hasEmit, gain, opacity, uLightSqrt;
    uniform vec3 albedoConst; uniform float useConst; uniform vec3 addLight; uniform float dbgMode, albedoAlpha; uniform vec3 tint;
    void main() {
      vec4 at = texture(albedoMap, vUv);
      vec3 alb = (useConst > 0.5 ? albedoConst : at.rgb) * tint;
      float a = albedoAlpha > 0.5 ? at.a : 1.0;
      if (a < 0.004) discard;
      vec4 l = texture(lightMap, vUv);
      vec3 light = (uLightSqrt > 0.5 ? (l.rgb * l.rgb) : (l.rgb * l.a)) * rgbmM * gain + addLight;
      vec3 col = alb * light;
      if (hasEmit > 0.5) { vec4 e = texture(emitMap, vUv); col += (uLightSqrt > 0.5 ? (e.rgb * e.rgb) : (e.rgb * e.a)) * emitM; }
      if (dbgMode > 0.5) col = dbgMode < 1.5 ? alb : (dbgMode < 2.5 ? light : (dbgMode < 3.5 ? vec3(fract(vUv * 64.0), 0.25) : vec3(vUv, 7.0)));
      outColor = vec4(col, opacity * a);
    }`;

  function bakedMaterial(maps, extra = {}) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      transparent: !!extra.transparent,
      depthWrite: !extra.transparent,
      uniforms: {
        albedoMap: { value: maps.albedo }, lightMap: { value: maps.light }, emitMap: { value: maps.emit || maps.light },
        rgbmM: { value: maps.M }, emitM: { value: maps.emitM || 16 }, hasEmit: { value: maps.emit ? 1 : 0 },
        uLightSqrt: { value: maps.lightSqrt ? 1.0 : 0.0 },
        gain: { value: extra.gain ?? LIGHT_GAIN.value }, opacity: { value: extra.opacity ?? 1.0 },
        tint: { value: new THREE.Vector3(...(extra.tint || [1, 1, 1])) },
        albedoConst: { value: new THREE.Vector3(...(extra.albedoConst || [1, 1, 1])) }, useConst: { value: extra.albedoConst ? 1 : 0 },
        addLight: { value: new THREE.Vector3(...(extra.addLight || [0, 0, 0])) },
        dbgMode: DBG, albedoAlpha: { value: extra.albedoAlpha ? 1 : 0 },
      },
      vertexShader: bakedVS,
      fragmentShader: bakedFS,
    });
  }

  function createSouthWallInfill(shellMaps) {
    const group = new THREE.Group();
    group.name = 'Seamless_South_Wall_Infill';

    const wallMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: {
        albedoMap: { value: shellMaps.albedo },
        lightMap: { value: shellMaps.light },
        rgbmM: { value: shellMaps.M },
        uLightSqrt: { value: shellMaps.lightSqrt ? 1.0 : 0.0 },
        gain: LIGHT_GAIN,
        dbgMode: DBG,
      },
      vertexShader: /* glsl */`
        out vec3 vPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */`
        precision highp float;
        in vec3 vPos;
        out vec4 outColor;
        uniform sampler2D albedoMap, lightMap;
        uniform float rgbmM, gain, dbgMode, uLightSqrt;
        vec3 decLight(vec2 uv) {
          vec4 l = texture(lightMap, uv);
          return (uLightSqrt > 0.5 ? (l.rgb * l.rgb) : (l.rgb * l.a)) * rgbmM * gain;
        }
        void main() {
          float tx = clamp((vPos.x - 0.588) / 1.224, 0.0, 1.0);
          float vy = clamp((vPos.y + 0.2) / 3.2, 0.0, 1.0);
          float vyL = max(vy, 0.125);
          float vyR = max(vy, 0.115);

          float dv = 0.008;
          vec2 uvL0 = vec2(0.296, clamp(mix(0.77711, 0.97643, vyL - dv), 0.785, 0.972));
          vec2 uvL1 = vec2(0.296, clamp(mix(0.77711, 0.97643, vyL),      0.785, 0.972));
          vec2 uvL2 = vec2(0.296, clamp(mix(0.77711, 0.97643, vyL + dv), 0.785, 0.972));
          vec3 lightL = (decLight(uvL0) + 2.0 * decLight(uvL1) + decLight(uvL2)) * 0.25;

          vec2 uvR0 = vec2(clamp(mix(0.84936, 0.65004, vyR - dv), 0.654, 0.845), 0.695);
          vec2 uvR1 = vec2(clamp(mix(0.84936, 0.65004, vyR),      0.654, 0.845), 0.695);
          vec2 uvR2 = vec2(clamp(mix(0.84936, 0.65004, vyR + dv), 0.654, 0.845), 0.695);
          vec3 lightR = (decLight(uvR0) + 2.0 * decLight(uvR1) + decLight(uvR2)) * 0.25;

          float s = smoothstep(0.0, 1.0, tx);
          vec3 light = mix(lightL, lightR, s);

          float topMix = smoothstep(2.22, 2.52, vPos.y) * smoothstep(0.0, 0.14, tx) * smoothstep(1.0, 0.86, tx);
          if (topMix > 0.001) {
            float tyTop = clamp((vPos.y - 2.23) / 0.77, 0.0, 1.0);
            vec2 uvTop = vec2(mix(0.925, 0.858, tx), mix(0.550, 0.506, tyTop));
            light = mix(light, decLight(uvTop), topMix);
          }

          vec2 uvAlb = vec2(clamp(mix(0.842, 0.658, vy), 0.658, 0.842), 0.740 + tx * 0.068);
          vec3 alb = texture(albedoMap, uvAlb).rgb;
          vec3 albL = texture(albedoMap, uvL1).rgb;
          vec3 albR = texture(albedoMap, uvR1).rgb;
          alb = mix(alb, albL, 1.0 - smoothstep(0.0, 0.10, tx));
          alb = mix(alb, albR, smoothstep(0.90, 1.0, tx));

          vec3 col = alb * light;
          if (dbgMode > 0.5) col = dbgMode < 1.5 ? alb : light;
          outColor = vec4(col, 1.0);
        }`,
    });

    const wallGeo = new THREE.PlaneGeometry(1.224, 2.802, 20, 24);
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.position.set(0.588 + 1.224 * 0.5, 2.802 * 0.5, -0.0005);
    wallMesh.rotation.y = Math.PI;
    wallMesh.name = 'A04-01_wall_S_seamless_infill';
    wallMesh.userData = { ssc_component: 'A04', ssc_component_name_cn: '奶油白墙面与圆角界面', t665u_group: 'shell' };
    group.add(wallMesh);

    const skirtMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: {
        albedoMap: { value: shellMaps.albedo },
        lightMap: { value: shellMaps.light },
        rgbmM: { value: shellMaps.M },
        uLightSqrt: { value: shellMaps.lightSqrt ? 1.0 : 0.0 },
        gain: LIGHT_GAIN,
      },
      vertexShader: /* glsl */`
        out vec3 vPos;
        out vec3 vNrm;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPos = wp.xyz;
          vNrm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */`
        precision highp float;
        in vec3 vPos;
        in vec3 vNrm;
        out vec4 outColor;
        uniform sampler2D albedoMap, lightMap;
        uniform float rgbmM, gain, uLightSqrt;
        vec3 decLight(vec2 uv) { vec4 l = texture(lightMap, uv); return (uLightSqrt > 0.5 ? (l.rgb * l.rgb) : (l.rgb * l.a)) * rgbmM * gain; }
        void main() {
          float tx = clamp((vPos.x - 0.586) / 1.228, 0.0, 1.0);
          float vy = (0.25 + 0.2) / 3.2;
          vec2 uvL = vec2(0.296, mix(0.77711, 0.97643, vy));
          vec2 uvR = vec2(mix(0.84936, 0.65004, vy), 0.695);
          vec3 light = mix(decLight(uvL), decLight(uvR), smoothstep(0.0, 1.0, tx));
          vec3 alb = texture(albedoMap, vec2(0.7613, 0.0544)).rgb;
          float shade = vNrm.y > 0.5 ? 1.06 : 0.92;
          outColor = vec4(alb * light * shade, 1.0);
        }`,
    });
    const skirtGeo = new THREE.BoxGeometry(1.228, 0.060, 0.013);
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.position.set(1.200, 0.030, -0.0065);
    skirtMesh.name = 'A03-04_skirting_seamless_infill';
    skirtMesh.userData = { ssc_component: 'A03', ssc_component_name_cn: '原木地板与薄踢脚', t665u_group: 'shell' };
    group.add(skirtMesh);

    return { group, wallMesh, skirtMesh };
  }

  function bulbMaterial(c) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { col: { value: new THREE.Vector3(...c) } },
      vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `precision highp float; out vec4 o; uniform vec3 col; void main(){ o = vec4(col, 1.0); }`,
    });
  }

  function haloMesh(bulbs, H) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    const c = new Float32Array(bulbs.length * 3);
    bulbs.forEach((b, i) => { c[3 * i] = b.p[0]; c[3 * i + 1] = b.p[2]; c[3 * i + 2] = -b.p[1]; });
    g.setAttribute('centre', new THREE.InstancedBufferAttribute(c, 3));
    g.instanceCount = bulbs.length;
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        radius: { value: H.radius }, col: { value: new THREE.Vector3(...H.colour) }, core: { value: H.core }, tail: { value: H.tail },
        coreK: { value: H.core_k ?? 40.0 }, tailP: { value: H.tail_p ?? 3.0 }, minFrac: { value: H.min_frac ?? 0.0 }, vpH: { value: 900.0 },
        projY: { value: 1.0 },
      },
      vertexShader: /* glsl */`
        in vec3 centre; out vec2 vq; uniform float radius, minFrac, vpH, projY;
        void main() {
          vq = (uv - 0.5) * 2.0;
          vec4 mv = viewMatrix * vec4(centre, 1.0);
          float pxPerM = 0.5 * vpH * projY / max(-mv.z, 0.05);
          float r = max(radius, minFrac * vpH / max(pxPerM, 1e-4));
          mv.xy += (uv - 0.5) * 2.0 * r;
          mv.z += min(r, 0.06);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        precision highp float; in vec2 vq; out vec4 o; uniform vec3 col; uniform float core, tail, coreK, tailP;
        void main() {
          float r = length(vq);
          if (r > 1.0) discard;
          float k = core * exp(-r * r * coreK) + tail * pow(max(1.0 - r, 0.0), tailP);
          o = vec4(col * k, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'T665U_bulb_halos';
    mesh.onBeforeRender = (r, s, cam) => {
      const sz = r.getDrawingBufferSize(new THREE.Vector2());
      m.uniforms.vpH.value = sz.y; m.uniforms.projY.value = cam.projectionMatrix.elements[5];
    };
    return mesh;
  }

  const R_B2T = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  function viewPose(v) {
    const mb = new THREE.Matrix4().set(...v.matrix_world.flat());
    const mt = R_B2T.clone().multiply(mb);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    mt.decompose(p, q, s);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const fb = new THREE.Vector3(fwd.x, -fwd.z, fwd.y);
    const [W, H] = v.res;
    const hfov = 2 * Math.atan(v.sensor_width / 2 / v.lens);
    return { pB: [p.x, -p.z, p.y], yaw: Math.atan2(fb.x, fb.y), pitch: Math.asin(Math.max(-1, Math.min(1, fb.z))), q, p, hfov, aspect: W / H };
  }
  function setHFov(hfov) {
    camera.fov = Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / camera.aspect)));
    camera.updateProjectionMatrix();
  }

  async function main() {
    status('载入海盐小屋与大肥鱼…');
    if (!FLOAT_RT) {
      fail('这个浏览器/显卡不支持浮点渲染缓冲（EXT_color_buffer_float），房间的光照没法正确显示。<br>请用最新版 <b>Chrome</b> 或 <b>Edge</b> 打开。');
      return;
    }
    if (TEST) {
      const w = +(Q.get('w') || 1280), h = +(Q.get('h') || 760);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      sizeTo(w, h);
    } else {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (MOBILE_MODE && pixelRatio > 1) {
        pixelRatio = Math.max(1, Math.min(pixelRatio, Math.sqrt(2200000 / (w * h))));
        renderer.setPixelRatio(pixelRatio);
      }
      sizeTo(w, h);
    }

    // === STAGE 1 FAST PARALLEL PRELOAD ===
    // In MOBILE_MODE: load manifest_fast.json + Meshopt room_mobile.glb?v=m3 + sqrt_rgb WebP lightmaps +
    // tex_half albedos + Meshopt dafeiyu_chibi_mobile.glb?v=m4-pearlD1 + chibi faceplates, with instant procedural sea-sky!
    // Stage 2 streams dafeiyu_adult_mobile.glb?v=m7-rig2-pearlD1 and a synthesized instrumental cue right after #loading hides.
    const manifestFile = MOBILE_MODE ? 'manifest_fast.json?v=m3' : 'manifest_t665u.json';
    const roomUrl = MOBILE_MODE
      ? (A + 'mobile/room_mobile.glb?v=m3')
      : (A + 'room_t665u.glb');
    const chibiUrl = MOBILE_MODE
      ? (A + 'mobile/dafeiyu_chibi_mobile.glb?v=m4-pearlD1')
      : (A + 'char/dafeiyu-chibi-v9-room.glb?v=r12');
    const chibiFaceUrl = MOBILE_MODE
      ? (A + 'mobile/dafeiyu_chibi_faceplates_mobile.webp?v=m2')
      : (A + 'char/dafeiyu-faceplates-4x2.png?v=r11');
    const adultOpts = MOBILE_MODE
      ? { modelUrl: A + 'mobile/dafeiyu_adult_mobile.glb?v=m7-rig2-pearlD1', faceAtlasUrl: A + 'mobile/dafeiyu_adult_faceplates_mobile.webp?v=m2' }
      : { modelUrl: A + 'char/dafeiyu_adult_v17_porcelain.glb?v=r16-rig2', faceAtlasUrl: A + 'char/dafeiyu_adult_faceplates_4x2.png?v=r12' };

    let adultAvatar = null;
    let adultLoadingPromise = null;
    let adultSpawnAnim = 1.0;
    function ensureAdultAvatar(isBoot = false, { silent = false } = {}) {
      if (adultAvatar) return Promise.resolve(adultAvatar);
      if (!adultLoadingPromise) {
        const useMgr = isBoot && !MOBILE_MODE;
        adultLoadingPromise = createAdultVisitorAvatar(scene, renderer, (frac) => {
          loadProgress.adultFrac = Math.max(0, Math.min(1, frac));
          if (useMgr) {
            refreshLoadProgress();
          } else if (!silent) {
            showToast(`👗 正在切回成年版大肥鱼 v17… ${Math.round(frac * 100)}%`, 6000);
          }
        }, Object.assign(useMgr ? { manager } : {}, adultOpts)).then((av) => {
          adultAvatar = av;
          loadProgress.adultFrac = 1;
          if (useMgr) refreshLoadProgress();
          if (roomFx) roomFx.registerAdultAvatar(av);
          if (MOBILE_MODE && roomFx) shadePearlD(av, roomFx.sharedUniforms);
          return av;
        }).catch((err) => {
          adultLoadingPromise = null;
          throw err;
        });
      }
      return adultLoadingPromise;
    }

    const meshoptP = window.__getMeshoptDecoder();
    const decodeP = probeDecode();
    const manifestP = fetch(A + manifestFile).then(r => r.json());
    const colourP = createColourPass(A);
    const gltfP = meshoptP.then((dec) => {
      const loader = new GLTFLoader(manager);
      if (dec) loader.setMeshoptDecoder(dec);
      return loader.loadAsync(roomUrl);
    });
    const avatarP = createDafeiyuAvatar(scene, renderer, manager, chibiUrl, chibiFaceUrl);
    const bootAdultP = (!MOBILE_MODE && START_VISITOR) ? ensureAdultAvatar(true) : Promise.resolve(null);

    const texturesP = Promise.all([decodeP, manifestP]).then(async ([dec, man]) => {
      DECODE = dec;
      if (!DECODE.ok) console.warn('decode probe:', JSON.stringify(DECODE));
      const isSqrtLight = man.light_encoding === 'sqrt_rgb';
      const groups = Object.keys(man.groups);
      const maps = {};
      const lowTex = renderer.capabilities.maxTextureSize < 4096;
      const pickTex = (G, k) => {
        const half = lowTex || (k === 'light' ? LV.halfLight : LV.halfAlbedo);
        return (half && G[k + '_half']) ? G[k + '_half'] : G[k];
      };
      await Promise.all(groups.map(async (g) => {
          const G = man.groups[g];
          const [albedo, light, emit] = await Promise.all([
            loadTex(pickTex(G, 'albedo'), { srgb: true, mips: true }),
            loadTex(pickTex(G, 'light'), { srgb: false, mips: false }),
            G.emit ? loadTex(pickTex(G, 'emit'), { srgb: false, mips: false }) : Promise.resolve(null),
          ]);
          maps[g] = { albedo, light, emit, M: G.light_M, emitM: G.emit_M, uvPerMetre: G.uv_per_m, lightSqrt: isSqrtLight };
      }));
      return { man, maps };
    });

    const [{ man, maps }, colour, gltf, avatar] = await Promise.all([
      texturesP,
      colourP,
      gltfP,
      avatarP,
      bootAdultP,
    ]);
    LIGHT_GAIN.value = man.light_gain ?? 1.0;
    const HALO = Object.assign({}, man.halo, { radius: 0.075, core: 6.0, tail: 0.9, min_frac: 0.0 }, man.halo_t667u || {}, window.__T667U_HALO || {});
    status('正在布置房间、道具与海浪…');

    // Animated Ocean + Sky exterior
    const exterior = createExterior();
    scene.add(exterior.sky, exterior.sea);

    // Upgraded Real-Time Lighting, Procedural PBR Detail Textures, Window Gobo, Caustics & HDR Bloom
    roomFx = createRoomFX({
      renderer,
      scene,
      lightGainUniform: LIGHT_GAIN,
      dbgUniform: DBG,
      qualityLevel: QUAL.level,
      onMoodChange(mood) {
        $('btnMood').textContent = mood.btnLabel;
        $('shMoodIcon').textContent = mood.icon;
        $('shMoodLabel').textContent = mood.dockLabel;
        const label = `切换光影，当前为${mood.shortName}`;
        $('shMoodBtn').setAttribute('aria-label', label);
        $('shMoodBtn').title = label;
      },
    });
    if (MOBILE_MODE) shadePearlD(avatar, roomFx.sharedUniforms);
    const makeRoomMat = (mObj, extra) => roomFx.createRoomMaterial(mObj, extra);

    // Room meshes (hide removed doorway meshes)
    const mats = {};
    const meshes = [];
    const furMeshes = [];
    const SAN = (n) => THREE.PropertyBinding.sanitizeNodeName(n);
    const furByName = {};
    for (const [k, v] of Object.entries(man.fur)) furByName[SAN(k)] = v;
    const furTint = (fi) => (man.fur_tint && man.fur_tint[fi.Source]) || [1, 1, 1];

    const isRemovedDoorObj = (name) => (
      name.startsWith('A05-') ||
      name.startsWith('A03-06+A05-07') ||
      name === 'A04-01_wall_S_lintel'
    );

    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (isRemovedDoorObj(o.name)) {
        o.visible = false;
        return;
      }
      const ud = o.userData || {};
      const g = ud.t665u_group || (o.parent && o.parent.userData && o.parent.userData.t665u_group);
      if (!g) return;
      o.userData.t665u_group = g;
      if (g === 'bulbs') {
        o.material = bulbMaterial(man.bulb_camera_rgb);
      } else if (o.name.startsWith('A02-04')) {
        if (!mats.curtain) mats.curtain = makeRoomMat(maps[g], { group: 'curtain', transparent: true, albedoAlpha: true });
        o.material = mats.curtain;
        o.renderOrder = 2;
      } else if (g === 'decal') {
        if (!mats[g]) mats[g] = makeRoomMat(maps[g], { group: 'decal', transparent: true, albedoAlpha: true });
        o.material = mats[g];
        o.renderOrder = 1;
      } else if (o.name.startsWith('B06-05')) {
        o.material = makeRoomMat(maps[g], { group: g, matKind: 3.25 });
      } else if (furByName[SAN(o.name)] || furByName[o.name]) {
        const fi = furByName[SAN(o.name)] || furByName[o.name];
        o.material = makeRoomMat(maps[g], { group: g, tint: furTint(fi) });
      } else if (o.name.startsWith('E01-') || o.name.includes('_A_front_blue_dot') || o.name.startsWith('E04-')) {
        // Movable carryable props get a tiny ambient lift so they stay crisp & bright anywhere in Dafeiyu's hands!
        if (!mats.propsMovable) mats.propsMovable = makeRoomMat(maps[g], { group: 'props', addLight: [0.06, 0.06, 0.06] });
        o.material = mats.propsMovable;
      } else {
        if (!mats[g]) mats[g] = makeRoomMat(maps[g], { group: g });
        o.material = mats[g];
      }
      o.frustumCulled = true;
      meshes.push(o);
      const fi = furByName[SAN(o.name)] || furByName[o.name];
      if (fi) furMeshes.push([o, fi]);
    });
    scene.add(gltf.scene);

    // Seamless South wall & baseboard (sharing identical PBR/Gobo/Shadow/Caustics shading)
    const southInfill = roomFx.createSouthWallInfill(maps.shell);
    scene.add(southInfill.group);
    meshes.push(southInfill.wallMesh, southInfill.skirtMesh);

    // Fur shells (disabled on mobile for high FPS & low VRAM; full 12-shell fur preserved on desktop!)
    const furGroup = new THREE.Group(); furGroup.name = 'T665U_fur';
    if (!MOBILE_MODE) {
      for (const [o, fi] of furMeshes) {
        const G = maps[o.userData.t665u_group];
        const w = o.userData.t665u_weight || 1.0;
        const sh = buildFurShells(o, fi, G, {
          shells: state.shells, uvPerMetre: G.uvPerMetre * w, cellScale: 0.55, fadeNear: 1.8, fadeFar: 3.2,
          gain: LIGHT_GAIN.value, tint: furTint(fi), a2c: LV.msaa > 0 && Q.get('a2c') !== '0',
        });
        if (sh) furGroup.add(sh);
      }
    }
    scene.add(furGroup);
    const setShells = (n) => { state.shells = n; furGroup.children.forEach((s) => s.userData.setShells && s.userData.setShells(n)); };

    // Bulb halos
    const halos = haloMesh(man.bulbs, HALO);
    scene.add(halos);

    // Attach room shadow casters, fur/halo/exterior/character light sync & initial mood preset
    roomFx.attachSceneObjects({ meshes, furGroup, halos, exterior, avatar, colour });
    const details = window.__t667u_req('js/cottage_details.js');
    details.furnish(scene, meshes, roomFx);
    if (MOBILE_MODE) details.batchStatic(scene, meshes);
    if (adultAvatar) roomFx.registerAdultAvatar(adultAvatar);
    if (hdr) roomFx.setSize(hdr.width, hdr.height);
    const setMood = roomFx.setMood;
    setMood(Q.get('mood') || 'day');

    // Controls
    const walk = new WalkControls(camera, canvas, man.colliders);
    const orbit = new OrbitControls(camera, canvas);
    orbit.enabled = false;
    orbit.target.set(3.3, 0.4, -2.7);
    orbit.enableDamping = true;

    const views = man.cameras;
    const hideInOverview = meshes.filter((m) => m.name.startsWith('A04-04_ceiling') || m.name.startsWith('A06-'));

    // Interactive Props & Live TV Mini-Game
    function syncCarryButtons(prop) {
      const bBowl = $('btnBowl');
      const bPad = $('btnPad');
      const bUse = $('btnUse');
      if (bBowl) bBowl.textContent = prop?.id === 'bowl' ? '🍚 放回饭碗 (F)' : '🍚 端饭碗';
      if (bPad) bPad.textContent = prop?.id === 'pad' ? '🎮 放回手柄 (F)' : '🎮 拿手柄';
      if (bUse) {
        if (!prop) {
          bUse.classList.add('hide');
        } else {
          bUse.classList.remove('hide');
          bUse.textContent = prop.id === 'bowl' ? '😋 吃一口米饭 (R)' : (prop.id === 'pad' ? '⚡ 搓手柄大招 (R)' : '🐳 捏捏玩偶 (R)');
        }
      }
    }

    const interactions = createRoomInteractions({
      scene,
      gltfScene: gltf.scene,
      avatar,
      walk,
      camera,
      colour,
      showToast,
      onCarryChange: syncCarryButtons,
      onCycleMood: roomFx.cycleMood,
      getMoodName: () => (roomFx && roomFx.currentMood ? roomFx.currentMood.shortName : '海盐晴昼'),
    });

    // Dual-character mode: control Adult Long-Body Dafeiyu v17 visiting resident Smol Chibi Dafeiyu v9!
    let visitorMode = false;
    const chibiNpc = createResidentChibiNPC({
      avatar,
      walk,
      interactions,
      colliders: man.colliders,
      camera,
      bubbleEl: $('npcBubble'),
      showToast,
      cleanMode: CLEAN && Q.get('keepPrompt') !== '1',
    });

    const houseDecor = createHouseDecor3D({
      scene,
      gltfScene: gltf.scene,
      avatar,
      chibiNpc,
    });

    const updateRoleTags = CLEAN ? null
      : window.__t667u_req('js/role_tags.js').createRoleTags(canvas, camera, meshes);

    function updateVisitorFaceButton() {
      const btn = $('btnVFace');
      if (!btn || !adultAvatar) return;
      const fp = ADULT_FACEPLATES[adultAvatar.faceIndex] || ADULT_FACEPLATES[0];
      btn.textContent = `${fp.label} (${fp.id + 1}/8 · 4)`;
    }

    function syncVisitorUI() {
      $('barHost') && $('barHost').classList.toggle('hide', visitorMode);
      $('barVisitor') && $('barVisitor').classList.toggle('hide', !visitorMode);
      const t = $('infoTitle');
      const s = $('infoSub');
      const hs = $('helpShort');
      if (visitorMode) {
        if (t) t.textContent = '海盐小屋 × 成年版大肥鱼（玩家）& 小肥鱼';
        if (s) s.textContent = '单机陪伴 · 打米饭 / 电视双人游戏 / 8表情换脸 / 表情包图鉴';
        if (hs) hs.innerHTML = '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 走 · <kbd>Space</kbd> 跳 · <kbd>F</kbd> 逗小肥鱼 · <kbd>4</kbd> 换表情 · <kbd>5</kbd> 打米饭 · <kbd>6</kbd> 电视游戏机 · <kbd>7</kbd> 看跳舞 · <kbd>H</kbd> 说明';
        updateVisitorFaceButton();
        interactions.setVisitorHooks({
          active: true,
          getNpcWorldPos: () => chibiNpc.getNpcWorldPos(),
          getNpcPromptPos: () => chibiNpc.getNpcPromptPos(),
          onPat: () => chibiNpc.pat(adultAvatar),
          getNpcMeshes: () => chibiNpc.getNpcMeshes(),
          onInteractNpc: () => chibiNpc.onPlayerInteract(adultAvatar),
          onCueNpcProp: (propId) => {
            if (propId === 'bowl') {
              if (window.__COMPANION_HUB && window.__COMPANION_HUB.feedRice) window.__COMPANION_HUB.feedRice();
              else chibiNpc.cueActivity('eat_rice', true);
            } else if (propId === 'pad') {
              if (window.__TV_ARCADE && window.__TV_ARCADE.open) window.__TV_ARCADE.open('gomoku');
              else chibiNpc.cueActivity('play_tv', true);
            } else if (propId === 'plush') {
              chibiNpc.cueActivity('hug_plush', true);
            }
          },
        });
      } else {
        if (t) t.textContent = '海盐小屋 × 小肥鱼视角（按 P 切回成年版大肥鱼）';
        if (s) s.textContent = '12套动作 · 可跳跃上家具 · 饭碗/手柄/电视互动';
        if (hs) hs.innerHTML = '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 走(<kbd>Shift</kbd>跑) · <kbd>Space</kbd> 跳 · <kbd>P</kbd> 切回成年版大肥鱼 · <kbd>F</kbd> 互动 · <kbd>H</kbd> 说明';
        interactions.setVisitorHooks(null);
      }
    }

    async function setVisitorMode(on, { isBoot = false, deferAdult = false } = {}) {
      const want = !!on;
      if (want === visitorMode && (!want || adultAvatar || deferAdult)) return visitorMode;
      if (want) {
        if (!deferAdult) {
          try {
            await ensureAdultAvatar(isBoot);
          } catch (err) {
            console.error('[visitor] failed to load adult v17:', err);
            showToast('⚠️ 成年版大肥鱼 v17 模型加载失败：' + (err?.message || err), 4500);
            return false;
          }
        }
        if (interactions.carried) interactions.putDown(true);
        if (walk.sitting) walk.setSitting(false);
        walk.cancelAutoWalk();
        visitorMode = true;

        // Keep the two faces on opposite sides of the optical axis. Same rig on all screens.
        walk.pos.set(1.54, 1.68);
        walk.zPos = 0.0;
        walk.groundZ = 0.0;
        walk.vz = 0.0;
        walk.jumpWindup = 0.0;
        walk.jumpPendingVz = 0.0;
        walk.onGround = true;
        walk.charYaw = 2.86;
        walk.yaw = 0.215;
        walk.pitch = -0.18;
        walk.targetHeightStand = 0.58;
        walk.targetHeightSit = 0.52;
        walk.followDist = 1.64;
        walk.companionOffset = 0.149;
        walk.recenter = false;
        walk.startYaw = walk.yaw;
        walk.eye = walk.eyeTarget = 0.98;
        walk.eyeIndex = -1;

        chibiNpc.enterVisitorMode();
        if (adultAvatar) {
          adultAvatar.setTransform(walk.pos.x, walk.pos.y, walk.zPos, walk.charYaw, walk.groundZ);
          adultAvatar.setVisible(state.mode !== 'first');
          adultAvatar.triggerEmote('Wave');
        }
        setMode(state.mode === 'overview' ? 'third' : state.mode);
        syncVisitorUI();
        walk.apply();
        if (!isBoot) {
          showToast('👗 成年版大肥鱼 v17 已进屋！点小肥鱼或按 5~8 看她干饭/打机/跳手势舞，按 C 可切第一人称近看她~', 4800);
        }
        return true;
      } else {
        chibiNpc.exitVisitorMode();
        visitorMode = false;
        if (adultAvatar) adultAvatar.setVisible(false);
        walk.cancelAutoWalk();
        const [rx, ry] = walk._resolve(chibiNpc.pos.x, chibiNpc.pos.y, 2.05, 1.95);
        walk.pos.set(rx, ry);
        walk.zPos = 0.0;
        walk.groundZ = 0.0;
        walk.vz = 0.0;
        walk.jumpWindup = 0.0;
        walk.jumpPendingVz = 0.0;
        walk.onGround = true;
        walk.companionOffset = 0;
        walk.targetHeightStand = 0.40;
        walk.targetHeightSit = 0.34;
        walk.followDist = 1.55;
        walk.eye = walk.eyeTarget = 0.50;
        walk.eyeIndex = 0;
        walk.yaw = 0.36;
        walk.pitch = -0.18;
        setMode(state.mode);
        syncVisitorUI();
        walk.apply();
        showToast('🐟 已切回扮演屋主小大肥鱼 v9！按 P 随时换回成年版串门', 3000);
        return false;
      }
    }

    walk.onAvatarUpdate = (xB, yB, zB, charYaw, speedRatio, groundZ) => {
      if (visitorMode) {
        if (adultAvatar) {
          adultAvatar.setTransform(xB, yB, zB, charYaw, groundZ);
          adultAvatar.setMoving(speedRatio);
        }
      } else {
        avatar.setTransform(xB, yB, zB, charYaw, groundZ);
        avatar.setMoving(speedRatio);
      }
    };
    walk.onJump = () => {
      if (visitorMode) {
        if (adultAvatar) adultAvatar.triggerJump();
      } else {
        avatar.triggerJump();
      }
      interactions.particles.spawn(new THREE.Vector3(walk.pos.x, walk.zPos + 0.04, -walk.pos.y), '✨', 2, 0.14);
    };
    walk.onLand = () => {
      if (visitorMode) {
        if (adultAvatar) adultAvatar.notifyLanded();
      } else {
        avatar.notifyLanded();
      }
    };
    walk.onSitChange = (isSitting, seatId) => {
      if (visitorMode) return;
      avatar.setSitting(isSitting);
      const b = $('btnSit');
      if (b) b.textContent = isSitting ? '站起来 (E)' : '坐圆窝/垫 (E)';
      if (isSitting) {
        showToast(seatId === 'cushion' ? '🎮 坐上蓝色游戏圆垫！正对海景大电视开玩~' : '☁️ 窝进毛绒鲸尾圆窝啦！按 Space 可直接跳出来');
      }
    };

    function syncHostVis(wantVisible) {
      if (!houseDecor || houseDecor.isStandardAvatar()) {
        avatar.setVisible(wantVisible);
      } else {
        avatar.setVisible(true);
        houseDecor.applyAvatarVisibility();
      }
    }

    function setMode(mode) {
      state.mode = mode;
      const ov = mode === 'overview';
      hideInOverview.forEach((m) => { m.visible = !ov; });
      halos.visible = !ov && state.halo;
      walk.enabled = (mode === 'third' || mode === 'first');
      orbit.enabled = ov;

      if (mode === 'third') {
        syncHostVis(true);
        if (adultAvatar) adultAvatar.setVisible(visitorMode);
        camera.fov = MOBILE_MODE ? 58 : 56;
        camera.updateProjectionMatrix();
        walk.setViewMode('third');
      } else if (mode === 'first') {
        // In Adult Visitor first-person mode, keep Smol Chibi NPC visible so you can look right down at her!
        syncHostVis(visitorMode);
        if (adultAvatar) adultAvatar.setVisible(false);
        camera.fov = 65;
        camera.updateProjectionMatrix();
        walk.setViewMode('first');
      } else if (ov) {
        syncHostVis(true);
        if (adultAvatar) adultAvatar.setVisible(visitorMode);
        if (document.pointerLockElement) document.exitPointerLock();
        camera.position.set(3.3, 9.5, 4.2);
        orbit.target.set(3.3, 0.3, -2.7);
        camera.fov = 50;
        camera.updateProjectionMatrix();
        orbit.update();
      } else if (mode === 'preset') {
        syncHostVis(true);
        if (adultAvatar) adultAvatar.setVisible(visitorMode);
      }

      const btnCam = $('btnCam');
      if (btnCam) btnCam.textContent = mode === 'first' ? '第一人称 (C)' : '第三人称 (C)';
      const btnMode = $('btnMode');
      if (btnMode) btnMode.textContent = ov ? '回漫游 (O)' : '俯视 (O)';
      $('viewname') && $('viewname').classList.toggle('hide', mode !== 'preset' || !state.viewAt);
      $('crosshair') && $('crosshair').classList.toggle('hide', mode !== 'first');
      $('hintWalk') && ($('hintWalk').style.display = ov ? 'none' : '');
      $('hintOrbit') && ($('hintOrbit').style.display = ov ? '' : 'none');
    }

    function goView(name) {
      const v = views.find((x) => x.view === name);
      if (!v) return;
      setMode('preset');
      const P = viewPose(v);
      camera.quaternion.copy(P.q);
      camera.position.copy(P.p);
      setHFov(P.hfov);
      state.view = name;
      state.viewAt = [P.pB[0], P.pB[1]];
      $('viewname') && ($('viewname').textContent = (man.view_labels[name] || name) + '（按 WASD 或 C 回到跟拍大肥鱼）');
      $('viewname') && $('viewname').classList.remove('hide');
    }

    // Preset view list
    const list = $('viewlist');
    if (list) {
      for (const v of views) {
        if (v.view.startsWith('X1') || v.view.startsWith('XN')) continue;
        const b = document.createElement('button');
        b.textContent = man.view_labels[v.view] || v.view;
        b.title = v.view + ' · ' + v.camera;
        b.onclick = () => { goView(v.view); $('views').classList.remove('open'); };
        list.appendChild(b);
      }
    }

    const toggleCam = () => setMode(state.mode === 'first' ? 'third' : 'first');
    const toggleSit = () => {
      if (state.mode === 'overview' || state.mode === 'preset') setMode('third');
      if (walk.sitting) {
        walk.setSitting(false);
        return;
      }
      // Smart seat pick: if holding gamepad or closer to blue game cushion (4.95, 3.60), sit on cushion facing TV!
      const dCushion = Math.hypot(walk.pos.x - 4.95, walk.pos.y - 3.60);
      const dNest = Math.hypot(walk.pos.x - 3.25, walk.pos.y - 3.20);
      const spot = (interactions.carried?.id === 'pad' || dCushion < dNest) ? 'cushion' : 'nest';
      walk.sitAt(spot);
    };
    const triggerEmote = (name, label) => {
      if (state.mode === 'first' || state.mode === 'preset') setMode('third');
      if (visitorMode) {
        if (adultAvatar) {
          adultAvatar.triggerEmote(name);
          if (label) showToast(label, 2000);
        }
        return;
      }
      if (interactions.carried) interactions.putDown(true);
      avatar.triggerEmote(name);
      if (name === 'gwiyomi' && window.__ROOM_AUDIO) {
        if (window.__ROOM_AUDIO.unlock) window.__ROOM_AUDIO.unlock();
        if (window.__ROOM_AUDIO.preloadDanceMusic) window.__ROOM_AUDIO.preloadDanceMusic();
        if (window.__ROOM_AUDIO.startDanceMusic) {
          window.__ROOM_AUDIO.startDanceMusic({
            fromUser: true,
            getAnimTime: () => (avatar.getActionTime ? avatar.getActionTime('gwiyomi') : 0),
          });
        }
      }
      if (label) showToast(label, 2000);
    };
    const cycleAdultFace = () => {
      if (!visitorMode || !adultAvatar) return;
      const fp = adultAvatar.cycleFaceplate();
      updateVisitorFaceButton();
      if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.face();
      showToast(`✨ 成年大肥鱼切换表情：${fp.label} (${fp.id + 1}/8)`, 1800);
    };
    const doJump = () => {
      if (state.mode === 'overview' || state.mode === 'preset') setMode('third');
      walk.jump();
    };
    const toggleFur = () => { state.fur = !state.fur; furGroup.visible = state.fur; $('btnFur') && ($('btnFur').textContent = state.fur ? '毛绒：开' : '毛绒：关'); };
    const toggleHalo = () => { state.halo = !state.halo; halos.visible = state.halo && state.mode !== 'overview'; $('btnHalo') && ($('btnHalo').textContent = state.halo ? '光晕：开' : '光晕：关'); };
    const cycleMoodUI = () => {
      const m = roomFx.cycleMood();
      if (m) showToast(m.toast, 1800);
    };
    const setHelp = (open) => { $('help') && $('help').classList.toggle('hide', !open); $('helpShort') && $('helpShort').classList.toggle('hide', open); };
    const toggleViews = () => {
      const open = $('views').classList.toggle('open');
      if (open && document.pointerLockElement) document.exitPointerLock();
    };
    const cycleQuality = () => {
      const order = ['high', 'mid', 'low'];
      const next = order[(order.indexOf(state.quality) + 1) % order.length];
      const p = new URLSearchParams(location.search); p.set('q', next);
      location.search = p.toString();
    };

    // Wire buttons
    $('btnEnterVisitor') && ($('btnEnterVisitor').onclick = () => setVisitorMode(true));
    $('btnExitVisitor') && ($('btnExitVisitor').onclick = () => setVisitorMode(false));
    $('btnJump') && ($('btnJump').onclick = doJump);
    $('btnVJump') && ($('btnVJump').onclick = doJump);
    $('btnVWave') && ($('btnVWave').onclick = () => {
      triggerEmote('Wave', '👋 成年版大肥鱼向小肥鱼挥手打招呼~');
      if (Math.hypot(walk.pos.x - chibiNpc.pos.x, walk.pos.y - chibiNpc.pos.y) < 1.9 && chibiNpc.currentTask === 'idle') {
        chibiNpc.onPlayerInteract(null);
      }
    });
    $('btnVBow') && ($('btnVBow').onclick = () => triggerEmote('Bow', '🙇‍♀️ 优雅女仆提裙行礼~'));
    $('btnVHappy') && ($('btnVHappy').onclick = () => triggerEmote('Happy', '✨ 成年版大肥鱼开心雀跃！'));
    $('btnVFace') && ($('btnVFace').onclick = cycleAdultFace);
    $('btnVTee') && ($('btnVTee').onclick = () => {
      if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.tease();
      chibiNpc.onPlayerInteract(adultAvatar);
    });
    $('btnVEat') && ($('btnVEat').onclick = (event) => {
      if (window.__COMPANION_HUB && window.__COMPANION_HUB.feedRice) window.__COMPANION_HUB.feedRice(event);
      else chibiNpc.cueActivity('eat_rice', true);
    });
    $('btnVGame') && ($('btnVGame').onclick = () => {
      if (window.__TV_ARCADE && window.__TV_ARCADE.open) window.__TV_ARCADE.open('gomoku');
      else chibiNpc.cueActivity('play_tv', true);
    });
    $('btnVDance') && ($('btnVDance').onclick = (event) => {
      if (window.__ROOM_AUDIO) {
        if (window.__ROOM_AUDIO.unlock) window.__ROOM_AUDIO.unlock();
        if (window.__ROOM_AUDIO.preloadDanceMusic) window.__ROOM_AUDIO.preloadDanceMusic();
      }
      if (window.__COMPANION_HUB && window.__COMPANION_HUB.watchDance) window.__COMPANION_HUB.watchDance(event);
      else chibiNpc.cueActivity('dance_gwiyomi', true);
    });
    $('btnVNest') && ($('btnVNest').onclick = () => chibiNpc.cueActivity('sit_nest', true));

    $('btnBowl') && ($('btnBowl').onclick = () => { if (state.mode !== 'third') setMode('third'); interactions.fetchOrToggle('bowl'); });
    $('btnPad') && ($('btnPad').onclick = () => { if (state.mode !== 'third') setMode('third'); interactions.fetchOrToggle('pad'); });
    $('btnUse') && ($('btnUse').onclick = () => interactions.useCarried());
    $('btnSit') && ($('btnSit').onclick = toggleSit);
    $('btnWave') && ($('btnWave').onclick = () => triggerEmote('wave', '👋 大肥鱼向你挥挥手~'));
    $('btnThink') && ($('btnThink').onclick = () => triggerEmote('think', '🤔 歪头托腮思考鱼生…'));
    $('btnDance') && ($('btnDance').onclick = () => triggerEmote('dance', '💃 开心摇摆舞！再点一次或移动停止'));
    $('btnStretch') && ($('btnStretch').onclick = () => triggerEmote('stretch', '🙆 伸个大懒腰打哈欠~'));
    $('btnSleep') && ($('btnSleep').onclick = () => triggerEmote('sleep', '😴 眯眼打盹中… 移动即可叫醒'));
    $('btnGwiyomi') && ($('btnGwiyomi').onclick = () => triggerEmote('gwiyomi', '💖 海风舞2变脸手势舞！抹脖子 → 摇手冷脸 → 贴贴摇摆 → 比耶 Wink~'));

    $('btnCam') && ($('btnCam').onclick = toggleCam);
    $('btnMode') && ($('btnMode').onclick = () => setMode(state.mode === 'overview' ? 'third' : 'overview'));
    $('btnViews') && ($('btnViews').onclick = toggleViews);
    $('btnMood') && ($('btnMood').onclick = cycleMoodUI);
    const moodBtn = $('shMoodBtn');
    moodBtn.onclick = () => {
      cycleMoodUI();
      const audio = window.__ROOM_AUDIO;
      if (audio?.getState().unlocked) audio.sfx.uiClick();
    };
    // Let Space activate the focused button before the room's jump shortcut.
    moodBtn.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.stopPropagation();
    });
    moodBtn.disabled = false;
    $('btnFur') && ($('btnFur').onclick = toggleFur);
    $('btnHalo') && ($('btnHalo').onclick = toggleHalo);
    $('btnQuality') && ($('btnQuality').onclick = cycleQuality);
    $('btnQuality') && ($('btnQuality').textContent = '画质：' + LEVELS[state.quality].label);
    $('btnFull') && ($('btnFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); });
    $('btnHelp') && ($('btnHelp').onclick = () => setHelp($('help').classList.contains('hide')));

    const promptEl = $('prompt3d');
    if (promptEl) promptEl.onclick = () => interactions.interactPrimary();

    // Direct click on 3D props (rice bowl, gamepad, plushie, rice cooker, nightlight) when not dragging camera
    canvas.addEventListener('click', (e) => {
      if (walk.dragDist > 6) return;
      if (state.mode === 'overview') return;
      interactions.handleCanvasClick(e.clientX, e.clientY, canvas);
    });

    window.addEventListener('keydown', (e) => {
      if (document.body.classList.contains('sh-modal-open')) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      if (state.mode === 'preset' && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        setMode('third');
      }
      if (e.code === 'Space') { e.preventDefault(); doJump(); }
      if (e.code === 'KeyP') { setVisitorMode(!visitorMode); return; }
      if (e.code === 'KeyF') interactions.interactPrimary();
      if (visitorMode) {
        if (e.code === 'KeyR') cycleAdultFace();
        if (e.code === 'KeyE') chibiNpc.cueActivity('sit_nest', true);
        if (e.code === 'Digit1') triggerEmote('Wave', '👋 成年版大肥鱼向小肥鱼挥手~');
        if (e.code === 'Digit2') triggerEmote('Bow', '🙇‍♀️ 优雅女仆提裙行礼~');
        if (e.code === 'Digit3') triggerEmote('Happy', '✨ 开心雀跃！');
        if (e.code === 'Digit4') cycleAdultFace();
        if (e.code === 'Digit5') {
          if (window.__COMPANION_HUB && window.__COMPANION_HUB.feedRice) window.__COMPANION_HUB.feedRice(e);
          else chibiNpc.cueActivity('eat_rice', true);
        }
        if (e.code === 'Digit6') {
          if (window.__TV_ARCADE && window.__TV_ARCADE.open) window.__TV_ARCADE.open('gomoku');
          else chibiNpc.cueActivity('play_tv', true);
        }
        if (e.code === 'Digit7') {
          if (window.__ROOM_AUDIO) {
            if (window.__ROOM_AUDIO.unlock) window.__ROOM_AUDIO.unlock();
            if (window.__ROOM_AUDIO.preloadDanceMusic) window.__ROOM_AUDIO.preloadDanceMusic();
          }
          if (window.__COMPANION_HUB && window.__COMPANION_HUB.watchDance) window.__COMPANION_HUB.watchDance(e);
          else chibiNpc.cueActivity('dance_gwiyomi', true);
        }
        if (e.code === 'Digit8') chibiNpc.cueActivity('sit_nest', true);
      } else {
        if (e.code === 'KeyR') interactions.useCarried();
        if (e.code === 'KeyE') toggleSit();
        if (e.code === 'Digit1') triggerEmote('wave', '👋 大肥鱼向你挥挥手~');
        if (e.code === 'Digit2') triggerEmote('think', '🤔 歪头托腮思考鱼生…');
        if (e.code === 'Digit3') triggerEmote('dance', '💃 开心摇摆舞！');
        if (e.code === 'Digit4') triggerEmote('stretch', '🙆 伸个大懒腰打哈欠~');
        if (e.code === 'Digit5') triggerEmote('sleep', '😴 眯眼打盹中…');
        if (e.code === 'Digit6') triggerEmote('gwiyomi', '💖 海风舞2变脸手势舞！');
      }
      if (e.code === 'KeyC') toggleCam();
      if (e.code === 'KeyG') cycleMoodUI();
      if (e.code === 'KeyM') toggleFur();
      if (e.code === 'KeyL') toggleHalo();
      if (e.code === 'KeyO') setMode(state.mode === 'overview' ? 'third' : 'overview');
      if (e.code === 'KeyV') toggleViews();
      if (e.code === 'KeyH') setHelp($('help').classList.contains('hide'));
      if (e.code === 'Escape') $('views').classList.remove('open');
    });

    canvas.addEventListener('wheel', (e) => {
      if (state.mode === 'third') {
        walk.followDist = Math.max(0.65, Math.min(3.40, walk.followDist + Math.sign(e.deltaY) * 0.14));
      } else if (state.mode === 'first') {
        camera.fov = Math.max(30, Math.min(95, camera.fov + Math.sign(e.deltaY) * 3));
        camera.updateProjectionMatrix();
      }
    }, { passive: true });

    const resize = () => {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      const nextRatio = MOBILE_MODE && !TEST && !CLEAN && !MANUAL_STEP
        ? Math.max(1, Math.min(devicePixelRatio || 1, LV.ratio, Math.sqrt(2200000 / (w * h))))
        : pixelRatio;
      if (nextRatio !== pixelRatio) renderer.setPixelRatio(pixelRatio = nextRatio);
      if (hdr?.width === Math.floor(w * pixelRatio) && hdr?.height === Math.floor(h * pixelRatio)
          && camera.aspect === w / h) return;
      sizeTo(w, h);
    };
    if (!TEST) {
      resize();
      window.addEventListener('resize', resize);
      window.visualViewport?.addEventListener('resize', resize);
      if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    }

    // First-person component picker
    const ray = new THREE.Raycaster(); ray.far = 12;
    const centre = new THREE.Vector2(0, 0);
    let lastPick = 0;
    const pickable = meshes.filter((m) => m.userData.t665u_group !== 'bulbs');
    function pick(now) {
      const el = $('label');
      if (!el) return;
      if (!state.labels || state.mode !== 'first') { el.textContent = ''; return; }
      if (now - lastPick < 250) return;
      lastPick = now;
      ray.setFromCamera(centre, camera);
      const hit = ray.intersectObjects(pickable.filter((m) => m.visible), false)[0];
      if (!hit) { el.textContent = ''; return; }
      const u = hit.object.userData;
      const code = u.ssc_component || hit.object.name.replace(/^ALT_/, '').split('_')[0];
      const cn = u.ssc_component_name_cn || man.code_names[code] || man.code_names[code.split('-')[0]] || '';
      el.textContent = cn ? `${code} · ${cn}` : hit.object.name.replace(/_/g, ' ');
    }

    const gov = { t: 0, n: 0, steps: [] };
    function governor(dt) {
      if (TEST || CLEAN || MANUAL_STEP || !QUAL.auto || state.mode === 'overview' || document.hidden) return;
      gov.t += dt; gov.n++;
      if (gov.t < 3.0) return;
      const fps = gov.n / gov.t; gov.t = 0; gov.n = 0;
      if (fps >= 26) return;
      if (pixelRatio > 0.65) {
        pixelRatio = Math.max(0.65, pixelRatio * 0.84);
        renderer.setPixelRatio(pixelRatio); resize();
        gov.steps.push('分辨率 ×' + pixelRatio.toFixed(2));
      } else if (state.shells > 4) {
        setShells(Math.max(4, state.shells - 3));
        gov.steps.push('毛绒层 ' + state.shells);
      } else return;
      const el = $('fps'); if (el) el.title = '自动降画质：' + gov.steps.join(' → ');
    }

    setMode(Q.get('mode') || 'third');
    if (Q.get('view')) goView(Q.get('view'));
    furGroup.visible = state.fur;
    halos.visible = state.halo;
    if (START_VISITOR) {
      await setVisitorMode(true, { isBoot: true, deferAdult: MOBILE_MODE });
    } else {
      syncVisitorUI();
    }
    $('loading') && $('loading').classList.add('hide');
    window.__STAGE1_READY = true;
    window.__STAGE2_READY = !MOBILE_MODE;
    setHelp(false);
    if (visitorMode) {
      if (MOBILE_MODE) {
        try {
          const key = 'seasalt_arrived_v1';
          if (!localStorage.getItem(key)) {
            showToast('左下移动 · 拖动画面转身', 2700);
            const learn = () => { try { localStorage.setItem(key, '1'); } catch {} };
            document.addEventListener('pointerdown', learn, { once: true });
            document.addEventListener('keydown', learn, { once: true });
          }
        } catch {}
      } else {
        showToast('👗 欢迎来到海盐小屋！按 5 打米饭 · 按 6 打开电视游戏机 · 按 7 看跳舞 · 右上逛表情包图鉴与留言墙~', 4800);
      }
    } else {
      showToast('✨ 小肥鱼体验视角：按 P 随时切回操控成年版大肥鱼与小肥鱼互动！', 4500);
    }

    // === STAGE 2 SILENT BACKGROUND STREAMING (started right after first frame paints) ===
    let stage2Started = false;
    function startStage2Background() {
      if (!MOBILE_MODE || stage2Started) return;
      stage2Started = true;
      (async () => {
        try {
          if (START_VISITOR && !adultAvatar) {
            const av = await ensureAdultAvatar(false, { silent: true });
            if (av && visitorMode) {
              av.setTransform(walk.pos.x, walk.pos.y, walk.zPos, walk.charYaw, walk.groundZ);
              av.root.scale.setScalar(0.01);
              adultSpawnAnim = 0.0;
              av.setVisible(state.mode !== 'first');
              av.triggerEmote('Wave');
              updateVisitorFaceButton();
            }
            window.__STAGE2_ADULT_READY = true;
          }
        } catch (err) {
          console.warn('[stage2] adult load error:', err);
        }
        window.__STAGE2_PANO_READY = true; // The 3D harbour already drew on the first frame.
        try {
          if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.preloadDanceMusic) {
            window.__ROOM_AUDIO.preloadDanceMusic();
          }
        } catch {}
        window.__STAGE2_READY = true;
      })();
    }

    const tStart = performance.now();
    let lastT = tStart;
    let simElapsed = 0;
    let requestedShot = null;
    const screenPoint = new THREE.Vector3();
    // A remote rice/dance request can start while the rug is entirely behind the player.
    // Only cut to the performance once it begins. Movement, turning or jumping releases it.
    function watchResident(kind) {
      if (state.mode !== 'third' || !visitorMode || CLEAN || TEST) return;
      requestedShot = {kind, yaw:walk.yaw, pitch:walk.pitch, dist:walk.followDist, active:false};
    }
    function frameResident() {
      const shot = requestedShot;
      if (!shot) return;
      if (!visitorMode || state.mode !== 'third' || chibiNpc.currentTask !== shot.kind ||
          walk.yaw !== shot.yaw || walk.pitch !== shot.pitch || walk.followDist !== shot.dist ||
          walk.moveSpeedRatio > .03 || !walk.onGround || walk.jumpWindup > 0) {
        requestedShot = null;
        return;
      }
      if (!chibiNpc.performing) return;
      if (!shot.active) {
        camera.updateMatrixWorld();
        screenPoint.copy(chibiNpc.getNpcWorldPos()).project(camera);
        if (Math.abs(screenPoint.x)<.75 && Math.abs(screenPoint.y)<.68 && Math.abs(screenPoint.z)<1) {
          requestedShot=null;
          return;
        }
        shot.active = true;
      }
      const p = chibiNpc.getNpcWorldPos();
      const side = walk.pos.x > p.x ? -.37 : .37;
      camera.position.set(p.x+side,.67,p.z+1.18);
      camera.lookAt(p.x,p.y+.04,p.z);
    }
    let fpsT = 0, fpsN = 0;

    // Behind the entry camera. Cull before importing the display or requesting artwork.
    const albumBox=new THREE.Box3(new THREE.Vector3(1.15,.93,-.059),new THREE.Vector3(4.54,2.01,-.006));
    const albumView=new THREE.Frustum(), clipFromWorld=new THREE.Matrix4();
    let postcards=null, mounting=false, retryAlbum=0;
    function updatePostcards(dt){
      if(document.hidden)return;
      // The union box can span both side planes behind the camera. Reject it
      // when even the most oblique corner ray travels away from the south wall.
      const v=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
      if(v[10]>=Math.abs(v[2])/p[0]+Math.abs(v[6])/p[5]){
        if(postcards)postcards(0,albumView,false);
        return;
      }
      albumView.setFromProjectionMatrix(clipFromWorld.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const inView=camera.position.z<-.06 && albumView.intersectsBox(albumBox);
      if(postcards)postcards(dt,albumView,inView);
      else if(inView && !mounting && simElapsed>=retryAlbum){
        mounting=true;
        import(new URL('./js/postcard_wall.js?v=harbor2',document.baseURI).href)
          .then(({hangPostcards})=>{postcards=hangPostcards(THREE,scene,roomFx.sharedUniforms);})
          .catch(()=>{mounting=false;retryAlbum=simElapsed+30;});
      }
    }
    function stepFrame(dt = 1 / 30, customCam = null) {
      simElapsed += dt;
      if (state.mode === 'third' || state.mode === 'first') {
        walk.update(dt);
        if (!customCam) frameResident();
      } else if (state.mode === 'overview') {
        orbit.update();
      }
      if (customCam) {
        if (customCam.fov && Math.abs(camera.fov - customCam.fov) > 0.01) {
          camera.fov = customCam.fov;
          camera.updateProjectionMatrix();
        }
        if (customCam.pos) {
          camera.position.set(customCam.pos[0], customCam.pos[1], customCam.pos[2]);
        }
        if (customCam.lookAt) {
          camera.lookAt(customCam.lookAt[0], customCam.lookAt[1], customCam.lookAt[2]);
        }
      }
      camera.updateMatrixWorld(true);
      if (visitorMode) {
        chibiNpc.update(dt);
        if (adultAvatar) {
          if (adultSpawnAnim < 1.0) {
            adultSpawnAnim = Math.min(1.0, adultSpawnAnim + dt / 0.35);
            const ease = 1.0 - Math.pow(1.0 - adultSpawnAnim, 3);
            adultAvatar.root.scale.setScalar(Math.max(0.01, ease));
          }
          adultAvatar.update(dt, chibiNpc);
        }
      }
      avatar.update(dt);
      houseDecor.update(dt);
      interactions.update(dt, (CLEAN && Q.get('keepPrompt') !== '1') ? null : promptEl);
      exterior.update(camera, simElapsed);
      updatePostcards(dt);
      if (roomFx) roomFx.update(simElapsed, camera, state, !!(interactions.tvGame && interactions.tvGame.active));

      renderer.setRenderTarget(hdr);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
      renderer.render(scene, camera);
      updateRoleTags?.(visitorMode, avatar, adultAvatar, simElapsed, chibiNpc.currentTask === 'sea');
      const finalHdrTex = (roomFx && !MOBILE_MODE) ? roomFx.renderPost(renderer, hdr.texture, state.halo) : hdr.texture;
      colour.render(renderer, finalHdrTex, state.frame++);
      if (state.frame === 2) startStage2Background();
      if (state.frame >= 3) window.__ROAM_READY = true;
    }

    let lastModalRender = 0;
    let renderPaused = false;
    let rafHandle = 0;
    function scheduleNextFrame() {
      if (renderPaused) return;
      if (MANUAL_STEP && state.frame >= 4) return;
      rafHandle = requestAnimationFrame(frame);
    }
    function pauseRender() {
      renderPaused = true;
      if (rafHandle) {
        cancelAnimationFrame(rafHandle);
        rafHandle = 0;
      }
    }
    function resumeRender() {
      if (!renderPaused) return;
      renderPaused = false;
      lastT = performance.now();
      resize();
      scheduleNextFrame();
    }
    function resetEntryPose() {
      if (interactions.carried) interactions.putDown(true);
      walk.cancelAutoWalk();
      if (visitorMode) {
        walk.pos.set(1.54, 1.68);
        walk.zPos = 0.0;
        walk.groundZ = 0.0;
        walk.vz = 0.0;
        walk.onGround = true;
        walk.charYaw = 2.86;
        walk.yaw = 0.215;
        walk.pitch = -0.18;
        walk.followDist = 1.64;
        walk.companionOffset = 0.149;
        walk.recenter = false;
        walk.startYaw = walk.yaw;
        chibiNpc.enterVisitorMode();
        if (adultAvatar) {
          adultAvatar.setTransform(walk.pos.x, walk.pos.y, walk.zPos, walk.charYaw, walk.groundZ);
          adultAvatar.setVisible(state.mode !== 'first');
        }
        walk.apply();
      }
      houseDecor.applyAvatarVisibility();
    }

    function frame() {
      if (renderPaused) return;
      const now = performance.now();
      const modalOpen = document.body.classList.contains('sh-modal-open');
      if (modalOpen && state.frame >= 4 && (now - lastModalRender) < 450) {
        lastT = now;
        scheduleNextFrame();
        return;
      }
      if (modalOpen) lastModalRender = now;
      const realDt = (now - lastT) / 1000;
      const dt = Math.min(0.1, realDt);
      lastT = now;

      stepFrame(dt, null);
      pick(now);
      governor(Math.min(realDt, 2.0));

      fpsN++; fpsT += realDt;
      if (fpsT > 1) {
        $('fps') && ($('fps').textContent = (fpsN / fpsT).toFixed(0) + ' fps · 画质 ' + LEVELS[state.quality].label);
        fpsN = 0; fpsT = 0;
      }
      scheduleNextFrame();
    }

    window.__ROAM = {
      setMode, goView, toggleSit, doJump, triggerEmote, setShells, stepFrame, FLOAT_RT,
      setVisitorMode, chibiNpc, ADULT_FACEPLATES, cycleAdultFace, resize,
      MOBILE_MODE,
      setMood, roomFx,
      houseDecor,
      applyHouseConfig: (h) => houseDecor.applyHouseConfig(h),
      disposeHouseCustomAssets: () => houseDecor.disposeHouseCustomAssets(),
      pauseRender,
      resumeRender,
      isRenderPaused: () => renderPaused,
      resetEntryPose,
      getAdultAvatar: () => adultAvatar,
      isVisitorMode: () => visitorMode,
      walk, avatar, interactions, exterior, state, camera, renderer, scene, man, watchResident,
    };
    scheduleNextFrame();
    return window.__ROAM;
  }

      await main();
      return window.__ROAM;
    })().catch((e) => {
      bootPromise = null;
      console.error(e);
      fail('载入失败：' + (e && e.message ? e.message : e), e);
      throw e;
    });
    return bootPromise;
  };
})();
