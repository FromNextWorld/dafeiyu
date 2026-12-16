// Adult Long-Body Dafeiyu v17 Visitor Avatar + Resident Smol Chibi Dafeiyu v9 Autonomous NPC
// Lets the player control 1.12 m Adult v17 (porcelain 8-faceplate shader, 18 spring bones, 7 NLA clips)
// inside Sea Salt Cottage while 0.66 m Smol Chibi v9 lives autonomously in the room & interacts with you!
(function () {
  'use strict';
  window.__t667u_mods['js/visitor_adult.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');
    const { GLTFLoader } = window.__t667u_req('vendor/three/addons/loaders/GLTFLoader.js');
    const { surfaceHeightAt, wrapAngle } = window.__t667u_req('js/walk.js');

    const ADULT_HEIGHT = 1.12; // Cozy big-sister height inside 2.80 m cottage beside 0.66 m Smol Chibi v9

    const ADULT_FACEPLATES = [
      { id: 0, key: 'gentle',    label: '😊 温柔原貌',  partMix: [0, 0, 0] },
      { id: 1, key: 'happy',     label: '😄 开心开口笑', partMix: [0, 0, 1] },
      { id: 2, key: 'sassy',     label: '😏 俏皮斜眼说', partMix: [1, 1, 1] },
      { id: 3, key: 'deadpan',   label: '😒 死鱼眼嫌弃', partMix: [1, 1, 1] },
      { id: 4, key: 'laugh',     label: '😆 弯月大笑',  partMix: [1, 1, 1] },
      { id: 5, key: 'blink',     label: '😌 自然闭眼',  partMix: [1, 1, 0] },
      { id: 6, key: 'wink',      label: '😉 单眼俏皮',  partMix: [1, 0, 1] },
      { id: 7, key: 'surprised', label: '😮 惊喜亮眼',  partMix: [1, 1, 1] },
    ];

    const SPRING_BONE_CONFIG = [
      { name: 'Hair_Ahoge',   stiffness: 16.0, damping: 4.5, maxAngle: 0.28, phase: 0.0 },
      { name: 'Hair_Front_L', stiffness: 26.0, damping: 6.5, maxAngle: 0.012, phase: 0.7 },
      { name: 'Hair_Front_R', stiffness: 26.0, damping: 6.5, maxAngle: 0.012, phase: 1.4 },
      { name: 'Hair_Back_1',  stiffness: 14.0, damping: 4.8, maxAngle: 0.24, phase: 0.3 },
      { name: 'Hair_Back_2',  stiffness: 12.0, damping: 4.4, maxAngle: 0.30, phase: 0.9 },
      { name: 'Hair_Side_L1', stiffness: 15.0, damping: 5.0, maxAngle: 0.22, phase: 1.2 },
      { name: 'Hair_Side_L2', stiffness: 13.0, damping: 4.6, maxAngle: 0.28, phase: 1.9 },
      { name: 'Hair_Side_R1', stiffness: 15.0, damping: 5.0, maxAngle: 0.22, phase: 2.2 },
      { name: 'Hair_Side_R2', stiffness: 13.0, damping: 4.6, maxAngle: 0.28, phase: 2.8 },
      { name: 'EarFin_L',     stiffness: 18.0, damping: 4.2, maxAngle: 0.25, phase: 0.5 },
      { name: 'EarFin_R',     stiffness: 18.0, damping: 4.2, maxAngle: 0.25, phase: 1.8 },
      { name: 'Tail_1',       stiffness: 13.0, damping: 4.0, maxAngle: 0.26, phase: 0.4 },
      { name: 'Tail_2',       stiffness: 11.0, damping: 3.8, maxAngle: 0.32, phase: 1.1 },
      { name: 'Tail_3',       stiffness: 9.5,  damping: 3.5, maxAngle: 0.36, phase: 1.8 },
      { name: 'Skirt_F',      stiffness: 18.0, damping: 5.2, maxAngle: 0.24, phase: 0.2 },
      { name: 'Skirt_B',      stiffness: 18.0, damping: 5.2, maxAngle: 0.24, phase: 1.0 },
      { name: 'Skirt_L',      stiffness: 18.0, damping: 5.2, maxAngle: 0.22, phase: 1.6 },
      { name: 'Skirt_R',      stiffness: 18.0, damping: 5.2, maxAngle: 0.22, phase: 2.4 },
    ];

    function makeAdultContactShadow() {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
      g.addColorStop(0.0, 'rgba(8, 21, 39, 0.82)');
      g.addColorStop(0.55, 'rgba(19, 31, 58, 0.44)');
      g.addColorStop(1.0, 'rgba(40, 55, 85, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      for (const x of [46,82]) {
        const footprint = ctx.createRadialGradient(x,70,1,x,70,21);
        footprint.addColorStop(0,'rgba(6,18,43,.82)');
        footprint.addColorStop(1,'rgba(6,18,43,0)');
        ctx.fillStyle = footprint;
        ctx.fillRect(0,0,128,128);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.235, 32), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.004;
      disc.renderOrder = 2;
      disc.name = 'AdultDafeiyu_contact_shadow';
      return disc;
    }

    // Calibrated MeshLambertMaterial for Sea Salt Cottage's HalfFloat HDR + AgX High-Contrast colour pass
    // (hsvSat=1.30, exposure=+0.78 -> ~0.58 linear radiance gives unity white without blowing out fair skin or white apron!)
    function createCottageAdultMaterial(srcMat, maxAniso, faceUniforms, mobile) {
      const map = srcMat && srcMat.map ? srcMat.map : null;
      if (map) {
        map.anisotropy = maxAniso;
        map.colorSpace = THREE.SRGBColorSpace;
        map.needsUpdate = true;
      }
      const mat = new THREE.MeshLambertMaterial({
        map,
        color: new THREE.Color(0xffffff),
        side: THREE.DoubleSide,
      });
      mat.customProgramCacheKey = () => (mobile ? 'pearl-' : '') + (faceUniforms ? 'adult-v17-cottage-fp' : 'adult-v17-cottage-base');
      mat.onBeforeCompile = (shader) => {
        if (faceUniforms) {
          shader.uniforms.uFaceAtlas = faceUniforms.uFaceAtlas;
          shader.uniforms.uFaceIndex = faceUniforms.uFaceIndex;
          shader.uniforms.uPartMix = faceUniforms.uPartMix;
        }
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <uv_pars_vertex>',
            `#include <uv_pars_vertex>
            varying vec3 vLocalPos;
            ${faceUniforms ? `
            #ifndef USE_UV1
            attribute vec2 uv1;
            #endif
            #ifndef USE_UV2
            attribute vec2 uv2;
            #endif
            varying vec2 vFaceUv;
            varying float vFaceMask;` : ''}`
          )
          .replace(
            '#include <uv_vertex>',
            `#include <uv_vertex>
            ${faceUniforms ? `
            vFaceUv = uv1;
            vFaceMask = uv2.x;` : ''}`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vLocalPos = position;`
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <map_pars_fragment>',
            `#include <map_pars_fragment>
            varying vec3 vLocalPos;
            ${faceUniforms ? `
            uniform sampler2D uFaceAtlas;
            uniform float uFaceIndex;
            uniform vec3 uPartMix;
            varying vec2 vFaceUv;
            varying float vFaceMask;` : ''}`
          )
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            ${faceUniforms ? `
            float _isMouth = smoothstep(0.56, 0.61, vFaceUv.y);
            float _isRightEye = smoothstep(0.47, 0.53, vFaceUv.x);
            float _eyeMix = mix(uPartMix.x, uPartMix.y, _isRightEye);
            float _regionMix = mix(_eyeMix, uPartMix.z, _isMouth);
            float _fm = clamp(vFaceMask, 0.0, 1.0) * _regionMix;
            if (_fm > 0.001 && vFaceUv.x > 0.001 && vFaceUv.x < 0.999 && vFaceUv.y > 0.001 && vFaceUv.y < 0.999) {
              float _idx = floor(uFaceIndex + 0.5);
              float _col = mod(_idx, 4.0);
              float _row = floor(_idx / 4.0);
              float _tu = (clamp(vFaceUv.x, 0.003, 0.997) + _col) * 0.25;
              float _tv = (clamp(vFaceUv.y, 0.003, 0.997) + _row) * 0.5;
              vec3 _faceCol = texture2D(uFaceAtlas, vec2(_tu, _tv)).rgb;
              diffuseColor.rgb = mix(diffuseColor.rgb, _faceCol, _fm);
            }` : ''}
            ${mobile ? `
            // Bind coordinates stay attached to the six existing studs through skinning.
            vec3 p = vLocalPos;
            if (p.z > 0.132 && abs(p.x) < 0.056 && p.y > 1.051 && p.y < 1.175) {
              vec2 centre = p.y > 1.134 ? vec2(0.036, 1.158) :
                            (p.y > 1.090 ? vec2(0.031, 1.110) : vec2(0.032, 1.070));
              vec2 q = (vec2(abs(p.x), p.y) - centre) / vec2(0.0101, 0.0095);
              q.x *= sign(p.x);
              float d = length(q);
              float falloff = 1.0 - smoothstep(1.08, 1.55, d);
              vec3 enamel = mix(vec3(0.57,0.232,0.058), vec3(1.0,0.72,0.31), clamp(0.52 + 0.38*q.y - 0.24*q.x, 0.0, 1.0));
              enamel += 0.38 * (1.0 - smoothstep(0.05,0.47,length(q-vec2(-0.28,0.34))));
              enamel += vec3(0.21,0.145,0.067) * smoothstep(0.60,0.78,d);
              vec3 piping = mix(vec3(0.029,0.034,0.112),enamel,1.0-smoothstep(0.86,1.05,d));
              diffuseColor.rgb = mix(diffuseColor.rgb,piping,falloff);
            }
            // Narrow UV fragments sample blue between stocking islands. Leave the whale behind the legs intact.
            if (p.y > 0.132 && p.y < 0.648 && abs(p.x) < 0.132 && p.z > -0.025) {
              float stain = smoothstep(0.034, 0.14, diffuseColor.b - diffuseColor.r);
              diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.825,0.784,0.813),stain);
            }
            ` : ''}
            ${mobile && faceUniforms ? `
            float skin = smoothstep(0.06,0.88,vFaceMask);
            float upper = skin * (1.0 - smoothstep(0.49,0.61,vFaceUv.y));
            vec3 ink = diffuseColor.rgb;
            float lash = 1.0 - smoothstep(0.04,0.37,ink.r);
            ink *= 1.0 - 0.23 * upper * lash;
            ink.b += 0.055 * upper * smoothstep(0.11,0.34,ink.b-ink.r);
            ink.gb *= vec2(1.0-0.035*skin,1.0-0.028*skin);
            diffuseColor.rgb = ink;
            ` : ''}
            float _luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            diffuseColor.rgb = mix(vec3(_luma), diffuseColor.rgb, 0.78);
            diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.93));`
          )
          .replace(
            '#include <opaque_fragment>',
            `float _isFace = smoothstep(1.27, 1.32, vLocalPos.y) * smoothstep(0.035, 0.070, vLocalPos.z);
            vec3 _evenFace = diffuseColor.rgb * 0.55;
            outgoingLight = mix(outgoingLight, max(outgoingLight, _evenFace), _isFace * 0.68);
            #include <opaque_fragment>`
          );
      };
      return mat;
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

    async function createAdultVisitorAvatar(scene, renderer, onProgress = null, opts = {}) {
      const loader = opts.manager ? new GLTFLoader(opts.manager) : new GLTFLoader();
      const meshoptDecoder = await window.__getMeshoptDecoder();
      if (meshoptDecoder) loader.setMeshoptDecoder(meshoptDecoder);
      const texLoader = opts.manager ? new THREE.TextureLoader(opts.manager) : new THREE.TextureLoader();
      const modelUrl = opts.modelUrl || './assets/char/dafeiyu_adult_v17_porcelain.glb?v=r16-rig2';
      const faceAtlasUrl = opts.faceAtlasUrl || './assets/char/dafeiyu_adult_faceplates_4x2.png?v=r12';
      const [gltf, faceAtlasTex] = await Promise.all([
        loader.loadAsync(modelUrl, (xhr) => {
          if (onProgress && xhr && xhr.total > 0) {
            onProgress(Math.min(1, xhr.loaded / xhr.total));
          }
        }),
        texLoader.loadAsync(faceAtlasUrl).catch(() => null),
      ]);

      const root = new THREE.Group();
      root.name = 'AdultDafeiyu_v17_Root';
      const model = gltf.scene;
      const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      const bonesByName = {};
      const meshes = [];

      if (faceAtlasTex) {
        faceAtlasTex.colorSpace = THREE.SRGBColorSpace;
        faceAtlasTex.flipY = false;
        faceAtlasTex.anisotropy = maxAniso;
        faceAtlasTex.minFilter = THREE.LinearMipmapLinearFilter;
        faceAtlasTex.magFilter = THREE.LinearFilter;
        faceAtlasTex.wrapS = THREE.ClampToEdgeWrapping;
        faceAtlasTex.wrapT = THREE.ClampToEdgeWrapping;
        faceAtlasTex.needsUpdate = true;
      }

      const faceUniforms = faceAtlasTex ? {
        uFaceAtlas: { value: faceAtlasTex },
        uFaceIndex: { value: 0.0 },
        uPartMix: { value: new THREE.Vector3(0, 0, 0) },
      } : null;

      model.traverse((o) => {
        if (o.isBone) bonesByName[o.name] = o;
        if (!o.isMesh) return;
        o.frustumCulled = false;
        const orig = Array.isArray(o.material) ? o.material[0] : o.material;
        const hasFaceUVs = !!(o.geometry && o.geometry.attributes && o.geometry.attributes.uv1 && o.geometry.attributes.uv2);
        o.material = createCottageAdultMaterial(orig, maxAniso, (faceUniforms && hasFaceUVs) ? faceUniforms : null, modelUrl.includes('dafeiyu_adult_mobile.glb'));
        meshes.push(o);
      });

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const scale = ADULT_HEIGHT / Math.max(1e-4, size.y);
      model.scale.setScalar(scale);
      model.position.set(0, -box.min.y * scale, 0);
      root.add(model);
      root.visible = false;
      scene.add(root);

      const shadow = makeAdultContactShadow();
      shadow.visible = false;
      scene.add(shadow);

      // Spring-bone physics state (18 bones: ahoge, hair strands, ear-fins, 3-seg tail, skirt)
      const springStates = [];
      for (const cfg of SPRING_BONE_CONFIG) {
        const bone = bonesByName[cfg.name];
        if (bone) {
          springStates.push({
            bone,
            cfg,
            angleX: 0,
            angleZ: 0,
            velX: 0,
            velZ: 0,
          });
        }
      }

      const mixer = new THREE.AnimationMixer(model);
      const actions = {};
      for (const clip of gltf.animations) {
        actions[clip.name] = mixer.clipAction(clip);
      }

      const { clamp, smoothstep } = THREE.MathUtils;
      const danceFaces = [1, 4, 6, 2];
      const gait = [actions.Idle, actions.Walk, actions.Run].filter(Boolean);
      const gestures = [actions.Wave, actions.Bow, actions.Happy, actions.Jump].filter(Boolean);
      for (const action of gait) action.setEffectiveWeight(action === actions.Idle ? 1 : 0).play();
      if (actions.Dance) {
        actions.Dance.setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(0).play();
      }
      for (const action of gestures) action.setEffectiveWeight(0);
      let currentName = 'Idle';
      let emoteName = null;
      let emoteTimer = 0;
      let emoteDur = 0;
      let jumping = false;
      let jumpPhase = 'none'; // 'none' | 'air' | 'land'
      let jumpAirHover = 0;
      let activeFaceId = 0;
      let elapsed = 0;
      let blinkTimer = 2.6;
      let blinkPhase = 0;
      let isBlinking = false;
      const prevRootPos = new THREE.Vector3();
      let hasPrevPos = false;
      let targetSpeed = 0, speed = 0;
      let baseYaw = 0, previousYaw = 0, turnRate = 0;
      let verticalSpeed = 0, landing = 0;
      let gazeYaw = 0, gazePitch = 0, bodyOffset = 0;
      let danceTime = -1, danceBlocked = false, danceWeight = 0, beatPhase = 0;

      function applyFaceUniforms(id) {
        if (!faceUniforms) return;
        const clamped = Math.max(0, Math.min(ADULT_FACEPLATES.length - 1, Math.round(id)));
        const entry = ADULT_FACEPLATES[clamped] || ADULT_FACEPLATES[0];
        faceUniforms.uFaceIndex.value = entry.id;
        faceUniforms.uPartMix.value.set(entry.partMix[0], entry.partMix[1], entry.partMix[2]);
      }

      function setFaceplate(idOrKey) {
        let entry = null;
        if (typeof idOrKey === 'number') {
          entry = ADULT_FACEPLATES[Math.max(0, Math.min(ADULT_FACEPLATES.length - 1, Math.round(idOrKey)))];
        } else if (typeof idOrKey === 'string') {
          entry = ADULT_FACEPLATES.find((f) => f.key === idOrKey) || ADULT_FACEPLATES[0];
        }
        if (!entry) return ADULT_FACEPLATES[0];
        activeFaceId = entry.id;
        applyFaceUniforms(entry.id);
        return entry;
      }

      function cycleFaceplate() {
        return setFaceplate((activeFaceId + 1) % ADULT_FACEPLATES.length);
      }

      function startGesture(name, rate) {
        const action = actions[name];
        action.reset().setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.setEffectiveTimeScale(rate).play();
      }

      // Walk and Run share a stride clock even at zero weight, so transitions
      // preserve the planted side. Gestures & Jump borrow weight from loops.
      // Baked Walk stride = 0.923 m/cycle -> at speed=1.0 (1.02 m/s), 1.105 cycles/s gives < 0.5 cm slip!
      function updateActions(dt) {
        speed += (targetSpeed - speed) * -Math.expm1(-dt * (targetSpeed > speed ? 8 : 7 - smoothstep(speed, 0.8, 1.8) * 3));
        const travel = smoothstep(speed, 0.015, 0.82);
        const run = smoothstep(speed, 0.92, 1.78);
        const walkCyclesPerSec = Math.max(0.55, 1.057 * Math.max(0.5, speed));
        const runCyclesPerSec = Math.max(1.15, 0.80 * speed);
        const cyclesPerSecond = walkCyclesPerSec * (1 - run) + runCyclesPerSec * run;
        actions.Walk.timeScale = cyclesPerSecond * actions.Walk.getClip().duration;
        actions.Run.timeScale = cyclesPerSecond * actions.Run.getClip().duration;

        // Segmented Jump playback controller:
        //   - 'air' : plays 0.00..0.54s (crouch -> launch -> airborne staggered high-knee tuck),
        //             then gently floats inside 0.34..0.54s until physical touchdown!
        //   - 'land': plays 0.58..0.90s deep knee-bend cushion & spring recovery, then blends to Idle/Walk!
        const jumpAct = actions.Jump;
        if (jumpAct && jumpPhase === 'air') {
          if (jumpAct.time >= 0.52) {
            jumpAirHover += dt;
            jumpAct.time = 0.44 + Math.sin(jumpAirHover * 4.2) * 0.08; // gently floats within 0.36..0.52s
            jumpAct.setEffectiveTimeScale(0.0);
          } else {
            jumpAct.setEffectiveTimeScale(1.0);
          }
        } else if (jumpAct && jumpPhase === 'land') {
          jumpAct.setEffectiveTimeScale(1.32); // snappy 0.24s landing cushion (0.58 -> 0.90s)
          if (jumpAct.time >= 0.885 || (targetSpeed > 0.25 && jumpAct.time >= 0.76)) {
            jumpPhase = 'none';
            jumping = false;
          }
        }

        const special = jumping ? 'Jump' : emoteName;
        let available = 1;
        for (const action of gestures) {
          const isJump = action.getClip().name === 'Jump';
          const goal = action.getClip().name === special ? 1 : 0;
          const blendRate = isJump ? (goal > 0.5 ? 28 : 11) : 13;
          const weight = action.weight + (goal - action.weight) * -Math.expm1(-dt * blendRate);
          action.setEffectiveWeight(weight < 0.0001 ? 0 : weight);
          available -= action.weight;
        }
        available = Math.max(0, available);
        const danceBlend = actions.Dance ? clamp(danceWeight * (1 - travel), 0, 1) : 0;
        if (actions.Dance) {
          actions.Dance.setEffectiveWeight(available * danceBlend);
        }
        actions.Idle.setEffectiveWeight(available * (1 - travel) * (1 - danceBlend));
        actions.Walk.setEffectiveWeight(available * travel * (1 - run));
        actions.Run.setEffectiveWeight(available * travel * run);
        currentName = special || (danceBlend > 0.45 ? 'Dance' : (travel < 0.5 ? 'Idle' : run < 0.5 ? 'Walk' : 'Run'));
        return available;
      }

      function setTransform(xB, yB, zB, yawRad, groundZ = 0) {
        root.position.set(xB, zB, -yB);
        baseYaw = Math.PI - yawRad;
        root.rotation.y = baseYaw + bodyOffset;
        const air = Math.max(0, zB - groundZ);
        shadow.visible = root.visible;
        const onRug = groundZ < .01 && Math.hypot(xB - 3.25, yB - 2.85) <= 1.70;
        shadow.position.set(xB, (onRug ? .009 : groundZ) + .003, -yB);
        const s = Math.max(0.55, 1.0 - air * 0.65);
        shadow.rotation.z = -yawRad;
        shadow.scale.setScalar(s);
        shadow.material.opacity = (shadow.userData.light ?? 1) * Math.max(0.24, 0.88 - air * 0.80);
      }

      function setVisible(v) {
        if (v && !root.visible) hasPrevPos = false;
        root.visible = !!v;
        shadow.visible = !!v;
      }

      function triggerJump() {
        jumping = true;
        jumpPhase = 'air';
        jumpAirHover = 0;
        emoteName = null;
        emoteTimer = 0;
        startGesture('Jump', 1.0);
        if (actions.Jump) {
          actions.Jump.time = 0.0;
          actions.Jump.setEffectiveWeight(1.0);
        }
      }

      function notifyLanded() {
        const impact = clamp(-verticalSpeed / 2.2, 0.60, 1.0);
        landing = Math.max(landing, impact);
        // Never hard-cut to Idle: enter Jump's 0.58s -> 0.90s deep landing cushion segment!
        if (actions.Jump) {
          jumpPhase = 'land';
          jumping = true;
          actions.Jump.paused = false;
          actions.Jump.enabled = true;
          actions.Jump.setLoop(THREE.LoopOnce, 1);
          actions.Jump.clampWhenFinished = true;
          actions.Jump.time = 0.58;
          actions.Jump.setEffectiveTimeScale(1.32);
          actions.Jump.setEffectiveWeight(1.0);
          actions.Jump.play();
        } else {
          jumpPhase = 'none';
          jumping = false;
        }
        // Inject clear downward landing whip impulse into all 18 spring bones (hair/tail/ears/skirt)!
        for (const st of springStates) {
          if (st.cfg.name.startsWith('Hair_Front')) continue;
          const mul = st.cfg.name.startsWith('Tail_') ? 3.2
            : st.cfg.name.startsWith('Hair_') ? 2.6
            : st.cfg.name.startsWith('Skirt_') ? 2.2
            : 2.0;
          st.velX += impact * mul;
        }
      }

      function setMoving(speedRatio) {
        targetSpeed = clamp(speedRatio, 0, 2.4);
        if (targetSpeed > 0.05) emoteName = null;
      }

      function triggerEmote(name) {
        if (!gestures.includes(actions[name]) || name === 'Jump') return;
        emoteName = name;
        emoteTimer = 0;
        emoteDur = Math.min(name === 'Happy' ? 2.2 : 2.4, actions[name].getClip().duration);
        startGesture(name, 1);
      }

      const _tmpVec = new THREE.Vector3();
      const _tmpLocalVel = new THREE.Vector3();
      const _tmpInvQ = new THREE.Quaternion();
      const _tmpQuat = new THREE.Quaternion();
      const _tmpEuler = new THREE.Euler();

      const eye = new THREE.Vector3();
      const rig = {};
      for (const name of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
        'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm']) {
        rig[name] = bonesByName['mixamorig' + name];
      }

      // Save the mixer's exact output on the first write to each bone.
      // A body layer and a spring can touch the same bone in any order.
      const poseBases = new Map();
      function overlay(bone, x, y, z) {
        let base = poseBases.get(bone);
        if (!base) {
          base = { q: new THREE.Quaternion(), touched: false };
          poseBases.set(bone, base);
        }
        if (!base.touched) {
          base.q.copy(bone.quaternion);
          base.touched = true;
        }
        bone.quaternion.multiply(_tmpQuat.setFromEuler(_tmpEuler.set(x, y, z, 'YXZ')));
      }

      function update(dt, resident) {
        const safeDt = clamp(dt, 0, 0.05);
        elapsed += safeDt;
        for (const [bone, base] of poseBases) {
          if (base.touched) bone.quaternion.copy(base.q);
          base.touched = false;
        }
        const locomotion = updateActions(safeDt);
        mixer.update(safeDt);

        const target = resident?.active ? resident.getLookTarget() : null;
        const performanceTime = resident?.active ? resident.danceTime : -1;
        if (performanceTime < 0 || performanceTime < danceTime) danceBlocked = false;
        if (performanceTime >= 0 && (targetSpeed > 0.05 || jumping)) danceBlocked = true;
        danceTime = performanceTime;
        const watching = danceTime >= 0 && !danceBlocked;
        danceWeight += ((watching ? 1 : 0) - danceWeight) * -Math.expm1(-safeDt * 7);
        if (watching) beatPhase = danceTime * Math.PI * 2 / 1.20;
        else beatPhase += safeDt * Math.PI * 2 / 1.20;

        const dx = target ? target.x - root.position.x : 0;
        const dz = target ? target.z - root.position.z : 0;
        const distance = Math.hypot(dx, dz);
        const bearing = distance > 0.001 ? Math.atan2(dx, dz) : baseYaw;
        const desiredOffset = watching ? wrapAngle(bearing - baseYaw) : 0;
        bodyOffset = wrapAngle(bodyOffset + wrapAngle(desiredOffset - bodyOffset) * -Math.expm1(-safeDt * 4.8));
        root.rotation.y = baseYaw + bodyOffset;

        const sampleDt = Math.max(0.0001, dt);
        if (!hasPrevPos) {
          prevRootPos.copy(root.position);
          previousYaw = root.rotation.y;
          hasPrevPos = true;
        }
        const rawTurn = wrapAngle(root.rotation.y - previousYaw) / sampleDt;
        previousYaw = root.rotation.y;
        turnRate += (clamp(rawTurn, -6, 6) - turnRate) * -Math.expm1(-safeDt * 9);
        _tmpVec.copy(root.position).sub(prevRootPos).divideScalar(sampleDt);
        prevRootPos.copy(root.position);
        _tmpLocalVel.copy(_tmpVec).applyQuaternion(_tmpInvQ.copy(root.quaternion).invert());
        verticalSpeed = clamp(_tmpLocalVel.y, -3, 3);
        landing *= Math.exp(-safeDt * 7);

        const travel = smoothstep(speed, 0.015, 0.9);
        const idle = (1 - travel) * locomotion * (1 - danceWeight);
        const breath = Math.sin(elapsed * 1.85);
        const shift = Math.sin(elapsed * 1.28 + 0.45) * idle;
        const sway = Math.sin(beatPhase) * danceWeight * (actions.Dance ? 0.18 : 1.0);
        const nod = Math.sin(beatPhase * 2 - 0.45) * danceWeight * (actions.Dance ? 0.25 : 1.0);
        const bank = clamp(turnRate * 0.032, -0.15, 0.15) * travel * locomotion;
        overlay(rig.Hips, 0, 0.008 * shift, 0.012 * shift - bank * 0.46 + 0.025 * sway);
        overlay(rig.Spine, 0.006 * breath * idle, 0, -0.008 * shift - bank * 0.36);
        overlay(rig.Spine1, 0.008 * breath * idle, 0, -bank * 0.18 - 0.012 * sway);
        overlay(rig.Spine2, 0.010 * breath * idle + 0.010 * nod, 0.018 * sway, 0);
        overlay(rig.LeftShoulder, 0.008 * breath * idle, 0, 0);
        overlay(rig.RightShoulder, 0.008 * breath * idle, 0, 0);

        // The authored head faces +Z in the root's frame. +X pitches it down.
        rig.Head.getWorldPosition(eye);
        const attention = target && !jumping
          ? (watching ? 1 : (1 - smoothstep(distance, 2.30, 2.60)) * (1 - travel)) : 0;
        const relative = wrapAngle(bearing - root.rotation.y);
        // Fade targets directly behind the body instead of flipping at +/- pi.
        const visible = attention * (1 - smoothstep(Math.abs(relative), 1.72, 2.88));
        const pitch = target ? Math.atan2(eye.y + 0.09 - target.y, Math.max(0.16, distance)) : 0;
        gazeYaw += (clamp(relative, -0.73, 0.73) * visible * (resident?.welcoming ? .35 : 1) - gazeYaw) * -Math.expm1(-safeDt * 6);
        gazePitch += (clamp(pitch, -0.28, resident?.welcoming ? .23 : .44) * visible - gazePitch) * -Math.expm1(-safeDt * 6);
        const headYaw = gazeYaw + clamp(turnRate * 0.060, -0.25, 0.25) * travel * locomotion;
        overlay(rig.Neck, 0.42 * gazePitch, 0.42 * headYaw, 0);
        overlay(rig.Head, 0.58 * gazePitch + 0.050 * nod, 0.58 * headYaw, 0.028 * sway);

        // Zero-deformation auto-blink + emote combo expressions
        let autoBlinkVal = 0;
        if (!isBlinking) {
          blinkTimer -= safeDt;
          if (blinkTimer <= 0) {
            isBlinking = true;
            blinkPhase = 0;
          }
        } else {
          blinkPhase += safeDt / 0.15;
          if (blinkPhase >= 1.0) {
            isBlinking = false;
            blinkTimer = 2.8 + Math.random() * 1.8;
          } else {
            autoBlinkVal = Math.sin(blinkPhase * Math.PI);
          }
        }

        let comboFaceId = null;
        if (emoteName) {
          emoteTimer += safeDt;
          const u = Math.min(1, emoteTimer / Math.max(0.1, emoteDur));
          if (emoteName === 'Wave') comboFaceId = u < 0.72 ? 4 : 1;
          else if (emoteName === 'Bow') comboFaceId = (u > 0.16 && u < 0.48) ? 5 : 0;
          else if (emoteName === 'Happy') comboFaceId = 4;
          if (emoteTimer >= emoteDur) {
            emoteName = null;
            emoteTimer = 0;
          }
        }

        if (watching && (!emoteName || emoteName === 'Happy')) {
          comboFaceId = danceFaces[Math.floor(danceTime / 0.9) % danceFaces.length];
        }
        const targetFaceId = comboFaceId !== null ? comboFaceId : activeFaceId;
        const canAutoBlink = targetFaceId === 0 || targetFaceId === 1 || targetFaceId === 2 || targetFaceId === 7;
        if (canAutoBlink && autoBlinkVal > 0.45) {
          applyFaceUniforms(5);
        } else {
          applyFaceUniforms(targetFaceId);
        }

        // Spring bone physics (hair, ahoge, ear-fins, whale tail, skirt)
        const planarSpeed = Math.min(4, Math.hypot(_tmpLocalVel.x, _tmpLocalVel.z));
        for (const st of springStates) {
          const { bone, cfg } = st;
          const breeze = Math.sin(elapsed * 2.4 + cfg.phase) * 0.032;
          const breezeZ = Math.cos(elapsed * 1.9 + cfg.phase) * 0.025;
          let targetX = breeze - _tmpLocalVel.z * 0.04 - verticalSpeed * 0.043 + landing * 0.18;
          let targetZ = breezeZ + _tmpLocalVel.x * 0.036 - turnRate * 0.025;
          if (cfg.name.startsWith('Tail_')) {
            targetZ += Math.sin(elapsed * 3.1 + cfg.phase) * (0.055 + planarSpeed * 0.024);
          } else if (cfg.name.startsWith('Skirt_F')) {
            targetX = Math.min(0.0, targetX) - planarSpeed * 0.022;
          }
          if (cfg.name.startsWith('Hair_Front')) {
            // The fringe sits directly on the forehead. Keep its pitch authored
            // and allow only a small lateral rotation, even on a hard landing.
            targetX = 0;
            targetZ *= 0.18;
          }
          const accX = (targetX - st.angleX) * cfg.stiffness - st.velX * cfg.damping;
          const accZ = (targetZ - st.angleZ) * cfg.stiffness - st.velZ * cfg.damping;
          st.velX += accX * safeDt;
          st.velZ += accZ * safeDt;
          st.angleX = THREE.MathUtils.clamp(st.angleX + st.velX * safeDt, -cfg.maxAngle, cfg.maxAngle);
          st.angleZ = THREE.MathUtils.clamp(st.angleZ + st.velZ * safeDt, -cfg.maxAngle, cfg.maxAngle);
          overlay(bone, st.angleX, 0, st.angleZ);
        }
      }

      return {
        root,
        model,
        shadow,
        meshes,
        mixer,
        actions,
        bonesByName,
        setTransform,
        setVisible,
        setMoving,
        triggerJump,
        notifyLanded,
        triggerEmote,
        setFaceplate,
        cycleFaceplate,
        update,
        get faceIndex() { return activeFaceId; },
        get currentAction() { return currentName; },
        get jumpPhase() { return jumpPhase; },
      };
    }

    // ==================== Resident Smol Chibi Dafeiyu v9 Autonomous NPC ====================
    const { RUG, MEAL, NEST_STEP, NEST_SEAT, createResidentPaths } = window.__t667u_req('js/resident_paths.js');

    function groundHeight(x, y) {
      const rug = Math.hypot(x - 3.25, y - 2.85) < 1.69 ? 0.009 : 0;
      return Math.max(rug, surfaceHeightAt(x, y));
    }

    function createResidentChibiNPC({ avatar, walk, interactions, colliders, camera, bubbleEl, showToast, cleanMode = false }) {
      const FISHBOWL_SPOT = [1.96, 1.98];
      const npcPos = new THREE.Vector2(...RUG);
      let npcZ = 0.0;
      let npcYaw = -2.45; // facing Adult v17 at (1.72, 1.58)
      let active = false;
      let npcSitting = false;
      let fishbowlDirective = null;
      const paths = createResidentPaths(colliders);
      let hop = null;
      let afterNest = null;
      let outing = null;

      // Dynamic collider injected into walk.extra so Adult v17 slides smoothly around Smol Chibi without clipping!
      const npcCollider = {
        code: 'NPC_CHIBI',
        hull: [],
      };

      const chibiMeshes = [];
      avatar.model.traverse((o) => {
        if (o.isMesh) chibiMeshes.push(o);
      });

      // Speech bubble state
      let bubbleText = '';
      let bubbleTimer = 0;
      const _proj = new THREE.Vector3();
      const _worldPos = new THREE.Vector3();
      const _promptPos = new THREE.Vector3();
      const lookTarget = new THREE.Vector3();

      function say(text, sec = 4.6) {
        if (bubbleEl) {
          delete bubbleEl.dataset.invite;
          bubbleEl.removeAttribute('role');
          bubbleEl.removeAttribute('tabindex');
        }
        bubbleText = text || '';
        bubbleTimer = sec;
        if (bubbleEl && bubbleText) {
          bubbleEl.textContent = bubbleText;
        }
      }

      function syncNpcCollider() {
        const idx = walk.extra.indexOf(npcCollider);
        if (!active || npcSitting || hop) {
          if (idx >= 0) walk.extra.splice(idx, 1);
          return;
        }
        const r = 0.17;
        npcCollider.hull = [
          [npcPos.x - r, npcPos.y - r],
          [npcPos.x + r, npcPos.y - r],
          [npcPos.x + r, npcPos.y + r],
          [npcPos.x - r, npcPos.y + r],
        ];
        if (idx < 0) walk.extra.push(npcCollider);
      }

      function buildWaypoints(tx, ty) {
        const goal = [tx, ty];
        return { goal, points: paths.route(npcPos.toArray(), goal, walk.pos), retry: 0 };
      }

      // The saddle is the low opening at the north side. Cross its rim only while airborne.
      const seatZ = 0.3485; // hip and slipper contacts on the sloping cream cushion
      function startNestHop(entering) {
        npcSitting = false;
        avatar.setSitting(false);
        avatar.triggerJump();
        hop = { entering, time: 0, from: npcPos.toArray(), z: npcZ, yaw: npcYaw };
      }

      function deferUntilGround(callback) {
        if (!hop && !npcSitting) return false;
        afterNest = callback;
        if (!hop) startNestHop(false);
        return true;
      }

      function stepNestHop(dt) {
        hop.time += dt;
        const t = Math.min(1, hop.time / 0.98);
        const blend = t * t * (3 - 2 * t);
        // Turn above the low saddle, keeping the tail clear while rising from the cushion.
        const turn = THREE.MathUtils.smoothstep(t, 0.16, 0.70);
        npcYaw = wrapAngle(hop.yaw + turn * wrapAngle((hop.entering ? Math.PI : 0) - hop.yaw));
        const to = hop.entering ? NEST_SEAT : NEST_STEP;
        const targetZ = hop.entering ? seatZ : groundHeight(...NEST_STEP);
        npcPos.set(hop.from[0] + (to[0] - hop.from[0]) * blend, hop.from[1] + (to[1] - hop.from[1]) * blend);
        npcZ = hop.z + (targetZ - hop.z) * blend + 0.66 * 4 * t * (1 - t);
        if (t < 1) return;
        const seated = hop.entering;
        hop = null;
        avatar.notifyLanded();
        if (seated) {
          npcSitting = true;
          avatar.setSitting(true);
          task.timer = 0;
          if (afterNest) startNestHop(false);
          else say('毛绒鲸尾圆窝软乎乎的，大姐姐也跳上来呀~ ☁️', 5.5);
        } else {
          const next = afterNest;
          afterNest = null;
          if (next) next();
          else task = { kind: 'return_to_rug', phase: 'walk', waypoints: buildWaypoints(...RUG), timer: 0, subStep: 0 };
        }
      }

      // Activity task state machine
      // task = { kind, phase, waypoints, timer, subStep, faceOverride }
      let task = null;
      let nextAutoTimer = 7.5;
      let autoCycleIdx = 0;
      let interactIdx = 0;
      const AUTO_CYCLE = ['look_around', 'eat_rice', 'dance_gwiyomi', 'play_tv', 'sit_nest', 'window_gaze'];

      function clearNpcTaskProps() {
        if (outing) endOuting();
        if (bubbleEl?.dataset.invite) say('', 0);
        if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.stopDanceMusic) {
          window.__ROOM_AUDIO.stopDanceMusic(0.22);
        }
        if (interactions.carried) {
          interactions.putDown(true);
        }
        avatar.setFaceIndex(null);
      }

      function facePoint(tx, ty, dt, speed = 8.0) {
        const dx = tx - npcPos.x;
        const dy = ty - npcPos.y;
        if (Math.hypot(dx, dy) < 1e-4) return;
        const greeting = task?.kind === 'welcome' || (!task && autoCycleIdx === 0);
        const target = Math.atan2(dx, dy + (greeting && tx === walk.pos.x ? -.28 : 0));
        npcYaw = wrapAngle(npcYaw + wrapAngle(target - npcYaw) * Math.min(1, dt * speed));
      }

      function cueActivity(kind, fromUser = false, opts = {}) {
        if (!active || deferUntilGround(() => cueActivity(kind, fromUser, opts))) return;
        clearNpcTaskProps();
        if (kind === 'look_around') {
          avatar.triggerEmote('think');
          task = {kind:'greet', phase:'act', timer:0, dur:2.9};
        } else if (kind === 'eat_rice') {
          if (fromUser && !opts.silentToast) showToast('🍚 小肥鱼哒哒跑去矮桌端大白米饭啦！', 2400);
          const needRefill = interactions.riceServings <= 0;
          if (needRefill) {
            say('碗空啦，先去电饭煲盛热米饭~ ♨️', 3.5);
            task = { kind: 'eat_rice', phase: 'refill_walk', waypoints: buildWaypoints(0.92, 1.15), timer: 0, subStep: 0 };
          } else {
            say('去端大白米饭吃咯~ 🍚', 3.0);
            task = { kind: 'eat_rice', phase: 'walk', waypoints: buildWaypoints(...MEAL), timer: 0, subStep: 0 };
          }
        } else if (kind === 'play_tv') {
          if (fromUser && !opts.silentToast) showToast('🎮 小肥鱼跑去拿手柄开墙面电视小游戏啦！', 2400);
          say('走！本鱼去搓两把抢大白米饭~ 🎮', 3.2);
          task = { kind: 'play_tv', phase: 'walk', waypoints: buildWaypoints(5.45, 2.76), timer: 0, subStep: 0 };
        } else if (kind === 'hug_plush') {
          if (fromUser && !opts.silentToast) showToast('🐳 小肥鱼跑去窗台抱小鲸鱼玩偶啦！', 2400);
          say('去抱窗台上的小鲸鱼娃娃~ 🐳', 3.0);
          task = { kind: 'hug_plush', phase: 'walk', waypoints: buildWaypoints(5.38, 4.38), timer: 0, subStep: 0 };
        } else if (kind === 'dance_gwiyomi') {
          if (fromUser && !opts.silentToast) showToast('💖 小肥鱼准备给你跳《海风舞2》变脸手势舞！', 2600);
          if (npcPos.distanceToSquared({ x: RUG[0], y: RUG[1] }) > 0.01) say('等一下，本鱼站到鲸鱼地毯上给你跳~ 💖', 2.8);
          task = { kind, phase: 'walk', waypoints: buildWaypoints(...RUG), timer: 0, subStep: 0, fromUser: !!fromUser };
        } else if (kind === 'sit_nest') {
          if (fromUser && !opts.silentToast) showToast('☁️ 小肥鱼窝进毛绒鲸尾圆窝啦！', 2400);
          say('去毛绒大圆窝里瘫一会儿~ ☁️', 3.0);
          task = { kind: 'sit_nest', phase: 'walk', waypoints: buildWaypoints(...NEST_STEP), timer: 0, subStep: 0 };
        } else if (kind === 'window_gaze') {
          say('看看今天窗外的大海波浪~ 🌊', 3.2);
          task = { kind: 'window_gaze', phase: 'walk', waypoints: buildWaypoints(4.25, 4.35), timer: 0, subStep: 0 };
        }
        nextAutoTimer = 11.0;
      }

      // Tapping the upper half of the resident is a pat. The reply itself offers
      // a short walk together. Ordinary body taps and F keep the four original responses.
      function pat(adult) {
        if (fishbowlDirective && fishbowlDirective.pose && fishbowlDirective.pose !== 'idle') {
          const msg = !fishbowlDirective.isAwake
            ? '💤 希希睡着了（手机没开机），有事塞进门口鱼邮筒，她醒来就看～'
            : `📱 她正「${fishbowlDirective.statusHeadline || '忙着自己的事'}」，去右上角「📮 鱼邮筒」留话给她吧～`;
          showToast && showToast(msg, 3200);
          return;
        }
        if (!active || deferUntilGround(() => pat(adult))) return;
        clearNpcTaskProps();
        avatar.setMoving(0);
        avatar.setFaceIndex(4);
        avatar.triggerEmote('wave');
        adult?.triggerEmote('Bow');
        interactions.particles.spawn(new THREE.Vector3(npcPos.x, npcZ+.62, -npcPos.y), '💗', 3, .14);
        task = { kind:'greet', phase:'act', timer:0, dur:3.0 };
        nextAutoTimer = 10;
        if (!bubbleEl || cleanMode) return;
        say('好舒服！一起看海 ›', 6.5);
        bubbleEl.dataset.invite = 'sea';
        bubbleEl.setAttribute('role', 'button');
        bubbleEl.tabIndex = 0;
      }

      // Open second pane, between the bookcase (x=2.00) and mullion (x=3.30).
      // Put the resident a little closer to the glass, looking out at the lantern.
      const seaGuest = [2.38, 4.795], seaHost = [2.94, 5.055];

      function endOuting() {
        if (!outing) return;
        if (walk.autoTarget === outing.leg) walk.cancelAutoWalk();
        outing = null;
        walk.walkingToSea = false;
        walk.recenter = true;
        task = null;
        nextAutoTimer = 9;
        say('',0);
      }

      function joinAtWindow() {
        if (!active || bubbleEl?.dataset.invite !== 'sea' || !walk.onGround) return;
        const stops = paths.route(walk.pos.toArray(), seaGuest, npcPos);
        if (!stops.length || !walk.enabled) {
          say('先来地毯上找我吧。', 2.6);
          return;
        }
        clearNpcTaskProps();
        outing = {leg:null, elapsed:0, yaw:walk.yaw, pitch:walk.pitch};
        walk.walkingToSea = true;
        // Let the small host clear the turn into the west aisle before following.
        function advance() {
          if (!outing) return;
          if (outing.leg && Math.hypot(walk.pos.x-outing.leg.x, walk.pos.y-outing.leg.y) > .14) {
            endOuting();
            return;
          }
          const step = stops.shift();
          if (step) {
            walk.walkTo(...step,.008,advance);
            outing.leg = walk.autoTarget;
            outing.leg.pace = outing.elapsed < .95 ? 0 : .86;
          } else {
            outing.leg = null;
            walk.charYaw = Math.atan2(6.82 - walk.pos.x, 27 - walk.pos.y);
          }
        }
        advance();
        say('窗前见！移动或跳跃可离开', 3);
        task = { kind:'sea', phase:'walk', waypoints:buildWaypoints(...seaHost), timer:0, subStep:0 };
      }
      bubbleEl?.addEventListener('click', joinAtWindow);
      bubbleEl?.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.stopPropagation();
          e.preventDefault();
          joinAtWindow();
        }
      });

      function onPlayerInteract(adultAvatar) {
        if (fishbowlDirective && fishbowlDirective.pose && fishbowlDirective.pose !== 'idle') {
          const msg = !fishbowlDirective.isAwake
            ? '💤 希希睡着了（手机没开机），有事放进门口鱼邮筒，她醒来就看～'
            : `📱 她正「${fishbowlDirective.statusHeadline || '抱着手机忙着'}」，去「📮 鱼邮筒」给她塞锦囊或纸条吧～`;
          showToast && showToast(msg, 3200);
          return;
        }
        if (!active || deferUntilGround(() => onPlayerInteract(adultAvatar))) return;
        clearNpcTaskProps();
        // Turn Adult v17 to face Smol Chibi & wave back if standing still
        if (adultAvatar && walk.moveSpeedRatio < 0.08) {
          walk.charYaw = Math.atan2(npcPos.x - walk.pos.x, npcPos.y - walk.pos.y);
          adultAvatar.triggerEmote('Wave');
        }
        npcYaw = Math.atan2(walk.pos.x - npcPos.x, walk.pos.y - npcPos.y);
        const idx = interactIdx % 4;
        interactIdx++;

        if (idx === 0) {
          avatar.setFaceIndex(0);
          avatar.triggerEmote('wave');
          interactions.particles.spawn(new THREE.Vector3(npcPos.x, npcZ + 0.56, -npcPos.y), '❤️', 2, 0.14);
          say('大姐姐好呀！欢迎来我的海盐小屋玩~ 👋', 4.6);
          task = { kind: 'greet', phase: 'act', waypoints: [], timer: 0, subStep: 0, dur: 3.2 };
        } else if (idx === 1) {
          avatar.setFaceIndex(3); // sassy deadpan 😒
          avatar.triggerEmote('think');
          interactions.particles.spawn(new THREE.Vector3(npcPos.x, npcZ + 0.56, -npcPos.y), '💭', 2, 0.12);
          say('呜…同样是大肥鱼，大姐姐腿怎么那么长！😒', 5.0);
          task = { kind: 'greet', phase: 'act', waypoints: [], timer: 0, subStep: 0, dur: 3.8 };
        } else if (idx === 2) {
          avatar.setFaceIndex(4); // crescent laugh ^▽^
          avatar.triggerEmote('dance');
          interactions.particles.spawn(new THREE.Vector3(npcPos.x, npcZ + 0.56, -npcPos.y), '✨', 3, 0.16);
          say('嘿嘿，大鲸鱼和小鲸鱼贴贴啦~ 🐳✨', 4.6);
          task = { kind: 'greet', phase: 'act', waypoints: [], timer: 0, subStep: 0, dur: 3.6 };
        } else {
          if (window.__ROOM_AUDIO) {
            if (window.__ROOM_AUDIO.unlock) window.__ROOM_AUDIO.unlock();
            if (window.__ROOM_AUDIO.preloadDanceMusic) window.__ROOM_AUDIO.preloadDanceMusic();
          }
          avatar.setFaceIndex(null);
          say('看本鱼给你跳变脸手势舞！抹脖子 → 比耶~ 💖', 5.5);
          cueActivity('dance_gwiyomi', true, { silentToast: true });
        }
        nextAutoTimer = 10.0;
      }

      function getForcedFishbowlPose() {
        const p = fishbowlDirective && fishbowlDirective.pose;
        return (p && p !== 'idle') ? p : null;
      }

      function applyFishbowlPoseAndSpot() {
        const forced = getForcedFishbowlPose();
        if (!forced) {
          avatar.setFishbowlPose?.(null);
          avatar.setFaceIndex?.(null);
          if (task && task.kind === 'fishbowl_spot') task = null;
          return;
        }
        if (!active) return;
        if (task && task.fromUser) return;
        if (outing || task?.kind === 'sea') return;
        if (npcSitting || hop) {
          deferUntilGround(() => applyFishbowlPoseAndSpot());
          return;
        }
        if (task && task.kind !== 'fishbowl_spot') {
          clearNpcTaskProps();
          say('', 0);
          task = null;
        }
        if (bubbleTimer > 0 && bubbleText && !forced) {
          say('', 0);
        }
        if (forced === 'sleep' && bubbleTimer > 0 && !bubbleEl?.dataset.invite) {
          say('', 0);
        }
        const dist = Math.hypot(npcPos.x - FISHBOWL_SPOT[0], npcPos.y - FISHBOWL_SPOT[1]);
        if (dist > 0.22) {
          if (!task || task.kind !== 'fishbowl_spot') {
            task = { kind: 'fishbowl_spot', phase: 'walk', waypoints: buildWaypoints(...FISHBOWL_SPOT), timer: 0, subStep: 0 };
          }
        } else {
          npcPos.set(...FISHBOWL_SPOT);
          npcZ = groundHeight(...FISHBOWL_SPOT);
          task = null;
        }
        avatar.setFishbowlPose?.(forced);
        avatar.setFaceIndex?.(forced === 'sleep' ? 5 : null);
      }

      function setFishbowlState(next) {
        fishbowlDirective = next ? { ...next } : null;
        const forced = getForcedFishbowlPose();
        if (!forced) {
          avatar.setFishbowlPose?.(null);
          avatar.setFaceIndex?.(null);
          if (task && task.kind === 'fishbowl_spot') task = null;
          return;
        }
        applyFishbowlPoseAndSpot();
      }

      function showEchoBubble(text, sec = 9.0) {
        if (!text || cleanMode) return;
        say(text, sec);
      }

      function enterVisitorMode() {
        active = true;
        if (interactions.carried) interactions.putDown(true);
        npcSitting = false;
        avatar.setSitting(false);
        avatar.setFaceIndex(null);
        avatar.setVisible(true);

        const forced = getForcedFishbowlPose();
        autoCycleIdx = 0;
        if (forced) {
          npcPos.set(...FISHBOWL_SPOT);
          npcZ = groundHeight(npcPos.x, npcPos.y);
          npcYaw = -2.25;
          avatar.setTransform(npcPos.x, npcPos.y, npcZ, npcYaw, npcZ);
          avatar.setFishbowlPose?.(forced);
          avatar.setFaceIndex?.(forced === 'sleep' ? 5 : null);
          task = null;
          say('', 0);
        } else {
          // Place Smol Chibi cleanly on the sunlit whale rug facing Adult v17!
          npcPos.set(...RUG);
          npcZ = groundHeight(npcPos.x, npcPos.y);
          npcYaw = Math.atan2(walk.pos.x - npcPos.x, walk.pos.y - npcPos.y);
          avatar.setFishbowlPose?.(null);
          avatar.setTransform(npcPos.x, npcPos.y, npcZ, npcYaw, npcZ);
          avatar.triggerEmote('wave');
          interactions.particles.spawn(new THREE.Vector3(npcPos.x, npcZ + 0.58, -npcPos.y), '❤️', 2, 0.14);
          say('你来啦，摸摸我的头呀！', 4.3);
          task = { kind: 'welcome', phase: 'act', waypoints: [], timer: 0, subStep: 0, dur: 3.2 };
          nextAutoTimer = 9.0;
        }
        syncNpcCollider();
      }

      function exitVisitorMode() {
        if (npcSitting || hop) {
          hop = afterNest = null;
          npcSitting = false;
          avatar.setSitting(false);
          npcPos.set(...NEST_STEP);
          npcZ = groundHeight(...NEST_STEP);
        }
        clearNpcTaskProps();
        active = false;
        task = null;
        bubbleTimer = 0;
        if (bubbleEl) bubbleEl.classList.add('hide');
        syncNpcCollider();
      }

      function stepWalkWaypoints(dt) {
        const route = task.waypoints;
        const from = npcPos.toArray();
        if (route.points.length && !paths.clearsPlayer(from, route.points[0], walk.pos)) {
          route.points = [];
          route.retry = 0;
        }
        if (!route.points.length) {
          route.retry -= dt;
          if (route.retry <= 0) {
            route.points = paths.route(from, route.goal, walk.pos);
            route.retry = 0.4;
          }
          if (!route.points.length) { avatar.setMoving(0); return false; }
        }
        const [tx, ty] = route.points[0];
        const dx = tx - npcPos.x, dy = ty - npcPos.y;
        const distance = Math.hypot(dx, dy);
        const step = Math.min(distance, 0.78 * dt);
        if (distance > 1e-6) {
          npcPos.set(npcPos.x + dx * step / distance, npcPos.y + dy * step / distance);
          npcYaw = wrapAngle(npcYaw + wrapAngle(Math.atan2(dx, dy) - npcYaw) * Math.min(1, dt * 10));
          npcZ = groundHeight(npcPos.x, npcPos.y);
          avatar.setMoving(0.78 / 0.95);
        }
        if (step === distance) {
          route.points.shift();
          if (!route.points.length) { avatar.setMoving(0); return true; }
        }
        return false;
      }

      function update(dt) {
        if (!active) return;

        if (outing) {
          outing.elapsed += dt;
          if (!walk.enabled || walk.autoTarget !== outing.leg || (!outing.leg && walk.moveSpeedRatio > .01) ||
              walk.jumpWindup > 0 || !walk.onGround || outing.elapsed > 18 ||
              walk.yaw !== outing.yaw || walk.pitch !== outing.pitch) endOuting();
          else {
            if (outing.leg && outing.elapsed >= .95) outing.leg.pace = .86;
            const blend = 1 - Math.exp(-4 * dt);
            const close = THREE.MathUtils.smoothstep(walk.pos.y, 2.65, 4.60);
            outing.yaw = walk.yaw = wrapAngle(walk.yaw + wrapAngle(.075 - walk.yaw) * blend);
            outing.pitch = walk.pitch += (-.148 - .065 * close - walk.pitch) * blend;
            // Keep the physical scale and lens. Ease back above the cushions.
            const frame = walk.seaFrame || 0;
            walk.seaFrame = frame + (close - frame) * blend;
            if (!outing.leg) {
              walk.recenter = false;
              walk.startYaw = .075;
              walk.companionOffset += (.267 - walk.companionOffset) * blend;
            }
          }
        }
        if (hop) {
          stepNestHop(dt);
        } else if (task) {
          if (task.phase === 'refill_walk') {
            if (stepWalkWaypoints(dt)) {
              interactions.interactCooker();
              say('电饭煲热米饭盛满咯，去拿饭碗~ 🍚', 3.2);
              task.phase = 'walk';
              task.waypoints = buildWaypoints(...MEAL);
              task.timer = 0;
            }
          } else if (task.phase === 'walk') {
            if (stepWalkWaypoints(dt)) {
              if (task.kind === 'return_to_rug' || task.kind === 'fishbowl_spot') {
                const wasFishbowl = task.kind === 'fishbowl_spot';
                task = null;
                if (wasFishbowl) {
                  const forced = getForcedFishbowlPose();
                  if (forced) {
                    avatar.setFishbowlPose?.(forced);
                    avatar.setFaceIndex?.(forced === 'sleep' ? 5 : null);
                  }
                }
              }
              else { task.phase = 'act'; task.timer = 0; task.subStep = 0; }
            }
          } else if (task.phase === 'act') {
            task.timer += dt;
            if (task.kind === 'sea') {
              facePoint(6.82,27,dt,9);
              if (!task.subStep) {
                task.subStep = 1;
                avatar.triggerEmote('stretch');
                say('听，浪花在拍礁石。', 3.8);
              }
              if (task.timer >= 7) endOuting();
            } else if (task.kind === 'welcome' || task.kind === 'greet') {
              facePoint(walk.pos.x, walk.pos.y, dt, 7.0);
              avatar.setMoving(0);
              if (task.timer >= (task.dur || 3.2)) {
                avatar.setFaceIndex(null);
                if (avatar.currentAction === 'dance') avatar.triggerEmote('dance'); // toggle off loop emote
                task = null;
              }
            } else if (task.kind === 'dance_gwiyomi') {
              facePoint(walk.pos.x, walk.pos.y, dt, 6.0);
              if (task.subStep === 0) {
                task.subStep = 1;
                avatar.setFaceIndex(null);
                avatar.triggerEmote('gwiyomi');
                say('看本鱼跳《海风舞2》变脸手势舞~ 💖', 6.0);
                if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.startDanceMusic) {
                  window.__ROOM_AUDIO.startDanceMusic({
                    fromUser: !!task.fromUser,
                    getAnimTime: () => (avatar.getActionTime ? avatar.getActionTime('gwiyomi') : task.timer),
                  });
                }
              }
              if (task.timer >= 11.45) {
                if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.stopDanceMusic) {
                  window.__ROOM_AUDIO.stopDanceMusic(0.22);
                }
                say('跳完啦！大姐姐觉得可爱吗~ 😊', 4.0);
                task = null;
              }
            } else if (task.kind === 'eat_rice') {
              facePoint(3.05, 1.55, dt, 7.0);
              if (task.subStep === 0) {
                task.subStep = 1;
                interactions.pickUp('bowl', true);
                say('大白米饭真香~ 嚼嚼嚼 🍚', 4.5);
              } else if (task.subStep === 1 && task.timer >= 1.2) {
                task.subStep = 2;
                interactions.useCarried(true);
              } else if (task.subStep === 2 && task.timer >= 3.2) {
                task.subStep = 3;
                interactions.useCarried(true);
                say('干完两大勺，超满足！😋', 3.4);
              } else if (task.timer >= 5.2) {
                interactions.putDown(true);
                task = null;
              }
            } else if (task.kind === 'play_tv') {
              facePoint(6.44, 2.70, dt, 7.0);
              if (task.subStep === 0) {
                task.subStep = 1;
                interactions.pickUp('pad', true);
                say('看本鱼搓手柄抢大白米饭！🎮⚡', 5.0);
              } else if (task.subStep === 1 && task.timer >= 1.3) {
                task.subStep = 2;
                interactions.useCarried(true);
              } else if (task.subStep === 2 && task.timer >= 3.0) {
                task.subStep = 3;
                interactions.useCarried(true);
              } else if (task.subStep === 3 && task.timer >= 4.7) {
                task.subStep = 4;
                interactions.useCarried(true);
                say('连招大满贯！大姐姐要一起玩吗~ 🏆', 3.6);
              } else if (task.timer >= 6.4) {
                interactions.putDown(true);
                task = null;
              }
            } else if (task.kind === 'hug_plush') {
              facePoint(walk.pos.x, walk.pos.y, dt, 6.0);
              if (task.subStep === 0) {
                task.subStep = 1;
                interactions.pickUp('plush', true);
                say('窗边小鲸鱼玩偶软乎乎的~ 🐳❤️', 4.6);
              } else if (task.subStep === 1 && task.timer >= 1.6) {
                task.subStep = 2;
                interactions.useCarried(true);
              } else if (task.timer >= 4.4) {
                interactions.putDown(true);
                task = null;
              }
            } else if (task.kind === 'sit_nest') {
              if (task.subStep === 0) {
                task.subStep = 1;
                startNestHop(true);
              } else if (task.timer >= 6.8) {
                startNestHop(false);
              }
            } else if (task.kind === 'window_gaze') {
              facePoint(4.25, 5.40, dt, 6.0);
              if (task.subStep === 0) {
                task.subStep = 1;
                avatar.triggerEmote('stretch');
                say('今天窗外的海浪好蓝呀~ 🌊', 4.6);
              } else if (task.timer >= 4.6) {
                task = null;
              }
            }
          }
        } else {
          // Idle watching mode or Fishbowl real-device projection pose
          const forced = getForcedFishbowlPose();
          avatar.setMoving(0);
          if (forced) {
            avatar.setFishbowlPose?.(forced);
            avatar.setFaceIndex?.(forced === 'sleep' ? 5 : null);
            npcYaw = wrapAngle(npcYaw + wrapAngle(-2.25 - npcYaw) * Math.min(1, dt * 4.0));
          } else {
            const distPlayer = Math.hypot(walk.pos.x - npcPos.x, walk.pos.y - npcPos.y);
            if (distPlayer < 1.85) {
              facePoint(walk.pos.x, walk.pos.y, dt, 6.0);
            }
            nextAutoTimer -= dt;
            if (nextAutoTimer <= 0) {
              const nextKind = AUTO_CYCLE[autoCycleIdx % AUTO_CYCLE.length];
              autoCycleIdx++;
              cueActivity(nextKind, false);
            }
          }
        }

        avatar.setTransform(npcPos.x, npcPos.y, npcZ, npcYaw, hop ? groundHeight(npcPos.x, npcPos.y) : npcZ);
        syncNpcCollider();

        // Update crisp projected HTML speech bubble above Smol Chibi's head
        if (bubbleEl) {
          if (bubbleTimer > 0 && bubbleText && !cleanMode) {
            bubbleTimer = Math.max(0, bubbleTimer - dt);
            _proj.set(npcPos.x, npcZ + 0.72, -npcPos.y).project(camera);
            if (_proj.z < 1.0 && Math.abs(_proj.x) < 0.96 && Math.abs(_proj.y) < 0.94) {
              const sxRaw = (_proj.x * 0.5 + 0.5) * window.innerWidth;
              const padX = Math.min(132, window.innerWidth * 0.34);
              const sx = Math.max(padX, Math.min(window.innerWidth - padX, sxRaw));
              const sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
              if (cleanMode || document.body.classList.contains('clean')) {
                bubbleEl.style.left = `${sx.toFixed(0)}px`;
                bubbleEl.style.top = `${Math.max(58, sy).toFixed(0)}px`;
              }
              bubbleEl.classList.remove('hide');
            } else {
              bubbleEl.classList.add('hide');
            }
          } else {
            bubbleEl.classList.add('hide');
          }
        }
      }

      return {
        enterVisitorMode,
        exitVisitorMode,
        cueActivity,
        onPlayerInteract, pat,
        say,
        showEchoBubble,
        setFishbowlState,
        update,
        getNpcMeshes: () => chibiMeshes,
        getNpcWorldPos: () => _worldPos.set(npcPos.x, npcZ + 0.32, -npcPos.y),
        getLookTarget: () => lookTarget.set(npcPos.x, npcZ + 0.66, -npcPos.y),
        get performing() { return task?.phase === 'act' && !hop; },
        get welcoming() { return task?.kind === 'welcome' || (!task && autoCycleIdx === 0); },
        get danceTime() { return task?.kind === 'dance_gwiyomi' && task.subStep === 1 ? task.timer : -1; },
        getNpcPromptPos: () => _promptPos.set(npcPos.x, npcZ + 0.44, -npcPos.y),
        get pos() { return npcPos; },
        get sitting() { return npcSitting; },
        get active() { return active; },
        get currentTask() { return task ? task.kind : 'idle'; },
      };
    }

    return {
      ADULT_HEIGHT,
      ADULT_FACEPLATES,
      createAdultVisitorAvatar,
      createResidentChibiNPC,
    };
  };
})();
