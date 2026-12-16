// Chibi Dafeiyu v9 avatar controller (0.66 m smol chibi, 12 clips, real-time two-hand prop socket & upper-body carry blend)
(function () {
  'use strict';
  window.__t667u_mods['js/character.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');
    const { GLTFLoader } = window.__t667u_req('vendor/three/addons/loaders/GLTFLoader.js');

    const CHAR_HEIGHT = 0.66; // smol Q-chibi height (~56 cm head crown + ahoge), cozy next to 0.33 m rice table & 1.25 m wardrobe
    const ARM_BONES = [
      'shoulder_L', 'upper_arm_L', 'forearm_L', 'hand_L',
      'shoulder_R', 'upper_arm_R', 'forearm_R', 'hand_R',
    ];
    const LOOP_EMOTES = new Set(['dance', 'sleep']);

    function makeContactShadow() {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d').createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0.0, 'rgba(8, 21, 39, 0.82)');
      g.addColorStop(0.50, 'rgba(19, 31, 58, 0.44)');
      g.addColorStop(1.0, 'rgba(40, 55, 85, 0.0)');
      const ctx = c.getContext('2d');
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
        opacity: 0.90,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.18, 32), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.004;
      disc.renderOrder = 2;
      disc.name = 'Dafeiyu_contact_shadow';
      return disc;
    }

    // Pearl D uses the room's animated sun, not a separate preset clock.
    // _DINK = contact occlusion, painted hair, sea bounce, textile. Face plates are excluded.
    function shadePearlD(avatar, room) {
      avatar.model.traverse(mesh => {
        if (!mesh.isMesh || !mesh.geometry.hasAttribute('_dink')) return;
        const mat = mesh.material;
        const original = mat.onBeforeCompile;
        const key = mat.customProgramCacheKey();
        mat.customProgramCacheKey = () => key + '-pearlD1';
        mat.onBeforeCompile = shader => {
          original(shader);
          if (mesh.geometry.hasAttribute('uv1') && mesh.name === 'Mesh_Dafeiyu') {
            // A few inward-wound slivers under the outer apron/stockings carry outward normals.
            // Restore the visible side before the original Lambert light loop, never on the face.
            shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
              #include <normal_fragment_maps>
              if (vLocalPos.y<1.04 && vLocalPos.y>.125 && dot(normal,vViewPosition)<0.) normal = -normal;`);
          }
          shader.uniforms.dWindowDir = room.uSunDir;
          shader.uniforms.dWindowCol = room.uSunColor;
          shader.uniforms.dWindowGain = room.uSunIntensity;
          shader.vertexShader = `
            attribute vec4 _dink;
            varying vec4 dPaint;
            varying float dWindow;
            uniform vec3 dWindowDir;
          ` + shader.vertexShader.replace('#include <project_vertex>', `
            #include <project_vertex>
            // Project the skinned vertex towards the north glazing, including soft mullion shadows.
            vec3 dP = (modelMatrix * vec4(transformed,1.)).xyz;
            float dDist = max(0.,5.42 + dP.z) / max(.12,-dWindowDir.z);
            vec2 dGlass = dP.xy + dWindowDir.xy*dDist;
            float dOpen = smoothstep(.03,.75,min(dGlass.x,6.60-dGlass.x)) *
                          (1.-smoothstep(2.49,3.04,dGlass.y));
            float dFrame = abs(mod(dGlass.x+.825,1.65)-.825);
            dWindow = .32+.68*dOpen*(.68+.32*smoothstep(.025,.12,dFrame));
            dPaint = _dink;
          `);
          shader.fragmentShader = `
            varying vec4 dPaint;
            varying float dWindow;
            uniform vec3 dWindowDir, dWindowCol;
            uniform float dWindowGain;
          ` + shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            // Derive stroke contrast from this atlas at neighbouring mip scales.
            vec3 dBase = diffuseColor.rgb;
            vec3 dWash = texture2D(map, vMapUv, 1.36).rgb;
            float dStroke = clamp(dot(dBase-dWash,vec3(.21,.56,.23)) / (.083+dot(dWash,vec3(.22,.55,.23))),-.55,.55);
          `).replace('#include <opaque_fragment>', `
            float dOccl = dPaint.x;
            float dHair = dPaint.y;
            float dSea = dPaint.z;
            float dCloth = dPaint.w;
            vec3 dV = normalize(vViewPosition);
            vec3 dN = faceforward(normal,-dV,normal);
            vec3 dL = mat3(viewMatrix)*dWindowDir;
            float dEdge = 1.-max(0.,dot(dV,dN));
            float dLit = dot(dL,dN);
            float dKey = dWindowGain*dWindow;
            float dFocus = smoothstep(-.38,.59,dLit);
            float dLine = smoothstep(.23,.91,dEdge)*smoothstep(-.43,.22,dLit);
            dLine *= 1.-.76*smoothstep(.18,.94,fwidth(dEdge));
            float dAccess = 1.-.57*dOccl;
            vec3 dSky = mix(vec3(.49,.73,1.),dWindowCol,.74);
            float dBright = smoothstep(.072,.42,dBase.b);
            float dTexture = dHair*.61+dCloth*.42;
            outgoingLight *= 1.+dTexture*dStroke;
            // Preserve the painted value range at the roots and in sewn folds.
            outgoingLight *= 1.-dOccl*vec3(.295,.249,.185)*(.73+.37*dWindowGain-.47*dFocus);
            outgoingLight *= 1.+dKey*dHair*(dFocus-.40)*.30;
            outgoingLight += dHair*dAccess*dSky*dKey*
               (dLine*(.082+.146*dBright) + dFocus*(.006+.019*dBright)) *
               (1.+.23*dStroke);
            // Pick up only the painted strand ridges. The lit side follows the actual window.
            vec3 dPane = normalize(mat3(viewMatrix)*vec3(0.,.08,-1.));
            float dArc = smoothstep(-.48,.24,dot(dN,dPane)+.48*dLit);
            float dThread = smoothstep(.018,.27,dStroke);
            float dBrush = dHair*(.23+.77*dBright)*(.43+.57*dArc)*dAccess;
            outgoingLight += dSky*dKey*dBrush*(.115*dThread+.044*dFocus);
            // A warm return on raised piping keeps the embroidery legible in low sun.
            float dWarm = smoothstep(.28,1.45,dWindowCol.r-dWindowCol.b);
            float dPiping = smoothstep(.23,.69,dBase.r)*dCloth;
            outgoingLight += dPiping*dWindowGain*dSky*(.12+.38*dArc+.50*dFocus)
              *(.036+.063*dWarm+.044*dThread)*dAccess;
            float thread = smoothstep(.10,.43,dBase.r-dBase.b);
            outgoingLight += dCloth*dSky*dKey*dAccess*
               (.083*dLine+.092*dFocus*thread+.058*max(0.,dStroke));
            // Broad cool sea bounce comes from below the window; the painted whites retain their shadows.
            vec3 dUp = mat3(viewMatrix)*vec3(0.,1.,0.);
            float dLow = smoothstep(-.54,.66,-dot(dN,dUp)+.34*dLit);
            float dBounce = dSea*dAccess*(.24+.76*dLow)*(.22+dKey)*(1.-.34*dWarm);
            outgoingLight += dBounce*vec3(.006,.068,.134)*(.24+.76*dBright);
            outgoingLight *= 1.-dBounce*vec3(.075,.016,.0);
            #include <opaque_fragment>`);
        };
      });
    }
    function createCalibratedCrayonMaterial(srcMat, maxAniso, faceUniforms = null, tail = false) {
      const map = srcMat.map || null;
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
      mat.customProgramCacheKey = () => tail ? 'crayon-fluke-v1' : (faceUniforms ? 'crayon-faceplate-v3' : 'crayon-base-v2');
      mat.onBeforeCompile = (shader) => {
        if (tail) {
          // The painted flukes turn across a navy skirt. Follow their actual skinned silhouette.
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `float flukeRim = 1.0 - smoothstep(0.08, 0.57, abs(dot(normal,normalize(vViewPosition))));
             outgoingLight += vec3(0.045,0.136,0.213) * flukeRim;
             #include <opaque_fragment>`
          );
        }
        if (faceUniforms) {
          shader.uniforms.uFaceAtlas = faceUniforms.uFaceAtlas;
          shader.uniforms.uFaceIndex = faceUniforms.uFaceIndex;
          shader.uniforms.uPartMix = faceUniforms.uPartMix;

          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <uv_pars_vertex>',
              `#include <uv_pars_vertex>
              #ifndef USE_UV1
              attribute vec2 uv1;
              #endif
              #ifndef USE_UV2
              attribute vec2 uv2;
              #endif
              varying vec2 vFaceUv;
              varying float vFaceMask;
              varying float vBindFacing;`
            )
            .replace(
              '#include <uv_vertex>',
              `#include <uv_vertex>
              vFaceUv = uv1;
              vFaceMask = uv2.x;
              vBindFacing = normal.z;`
            );

          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <map_pars_fragment>',
              `#include <map_pars_fragment>
              uniform sampler2D uFaceAtlas;
              uniform float uFaceIndex;
              uniform vec3 uPartMix;
              varying vec2 vFaceUv;
              varying float vFaceMask;
              varying float vBindFacing;`
            )
            .replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              float _isMouth = smoothstep(0.625, 0.665, vFaceUv.y);
              float _isRightEye = smoothstep(0.47, 0.53, vFaceUv.x);
              float _eyeMix = mix(uPartMix.x, uPartMix.y, _isRightEye);
              float _regionMix = mix(_eyeMix, uPartMix.z, _isMouth);
              // Object-space +Z is the face direction in both bind meshes.
              // The original blue iris remains eligible for eyelid replacement.
              vec2 _iris = (vec2(abs(vFaceUv.x - 0.5), vFaceUv.y) - vec2(0.232, 0.473)) / vec2(0.182, 0.200);
              float _outsideIris = smoothstep(0.90, 1.23, dot(_iris, _iris));
              float _hairBlue = smoothstep(0.012, 0.075, diffuseColor.b - max(diffuseColor.r, diffuseColor.g));
              float _surface = smoothstep(-0.25, 0.12, vBindFacing) * (1.0 - _outsideIris * _hairBlue);
              float _fm = clamp(vFaceMask, 0.0, 1.0) * _surface * _regionMix;
              if (_fm > 0.001 && vFaceUv.x > 0.001 && vFaceUv.x < 0.999 && vFaceUv.y > 0.001 && vFaceUv.y < 0.999) {
                float _idx = floor(uFaceIndex + 0.5);
                float _col = mod(_idx, 4.0);
                float _row = floor(_idx / 4.0);
                float _tu = (clamp(vFaceUv.x, 0.003, 0.997) + _col) * 0.25;
                float _tv = (clamp(vFaceUv.y, 0.003, 0.997) + _row) * 0.5;
                vec3 _faceCol = texture2D(uFaceAtlas, vec2(_tu, _tv)).rgb;
                diffuseColor.rgb = mix(diffuseColor.rgb, _faceCol, _fm);
              }
              float _luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
              diffuseColor.rgb = mix(vec3(_luma), diffuseColor.rgb, 0.76);
              diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.92));`
            );
        } else {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float _luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            diffuseColor.rgb = mix(vec3(_luma), diffuseColor.rgb, 0.76);
            diffuseColor.rgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.92));`
          );
        }
      };
      return mat;
    }

    // Extract target local quaternion of each arm bone at a given normalized time from a clip (for upper-body carry overlay!)
    function sampleClipArmQuats(clip, uNorm = 0.25) {
      const map = {};
      if (!clip) return map;
      const t = clip.duration * uNorm;
      for (const tr of clip.tracks) {
        if (!tr.name.endsWith('.quaternion')) continue;
        const boneName = tr.name.slice(0, tr.name.lastIndexOf('.'));
        if (!ARM_BONES.includes(boneName)) continue;
        const times = tr.times;
        const vals = tr.values;
        let idx = 0;
        while (idx + 1 < times.length && times[idx + 1] <= t) idx++;
        const q = new THREE.Quaternion(vals[idx * 4], vals[idx * 4 + 1], vals[idx * 4 + 2], vals[idx * 4 + 3]);
        map[boneName] = q;
      }
      return map;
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

    async function createDafeiyuAvatar(scene, renderer, manager, url, faceAtlasUrl = null) {
      const loader = new GLTFLoader(manager);
      const meshoptDecoder = await window.__getMeshoptDecoder();
      if (meshoptDecoder) loader.setMeshoptDecoder(meshoptDecoder);
      const texLoader = new THREE.TextureLoader(manager);
      const [gltf, faceAtlasTex] = await Promise.all([
        loader.loadAsync(url),
        texLoader.loadAsync(faceAtlasUrl || './assets/char/dafeiyu-faceplates-4x2.png?v=r11').catch(() => null),
      ]);

      const root = new THREE.Group();
      root.name = 'Dafeiyu_Avatar_Root';

      const model = gltf.scene;
      const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      const morphMeshes = [];
      const bonesByName = {};

      if (faceAtlasTex) {
        faceAtlasTex.colorSpace = THREE.SRGBColorSpace;
        faceAtlasTex.flipY = false; // Matches glTF TEXCOORD_1 (uv1.y=0 at top forehead, 1 at bottom chin)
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
        uPartMix: { value: new THREE.Vector3(0.0, 0.0, 0.0) }, // (leftEyeMix, rightEyeMix, mouthMix)
      } : null;

      model.traverse((o) => {
        if (o.isBone) bonesByName[o.name] = o;
        if (!o.isMesh) return;
        o.frustumCulled = false;
        const orig = Array.isArray(o.material) ? o.material[0] : o.material;
        const hasFaceUVs = !!(o.geometry && o.geometry.attributes && o.geometry.attributes.uv1 && o.geometry.attributes.uv2);
        const useFaceplate = !!(faceUniforms && hasFaceUVs && o.name.startsWith('dafeiyu_head_hair'));
        o.material = createCalibratedCrayonMaterial(orig, maxAniso, useFaceplate ? faceUniforms : null,
          url.includes('dafeiyu_chibi_mobile.glb') && o.name.startsWith('dafeiyu_tail'));
        if (o.morphTargetDictionary) {
          morphMeshes.push({ mesh: o, dict: o.morphTargetDictionary });
        }
      });

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const scale = CHAR_HEIGHT / Math.max(1e-4, size.y);
      model.scale.setScalar(scale);
      model.position.set(0, -box.min.y * scale, 0);
      root.add(model);
      scene.add(root);

      // Independent contact shadow in scene space so it stays planted on floor/sofa/table beneath jumping Dafeiyu!
      const shadow = makeContactShadow();
      scene.add(shadow);

      // Dedicated morning room lights for Dafeiyu (room ShaderMaterials ignore Three.js lights completely!)
      const hemi = new THREE.HemisphereLight(0xf2f7ff, 0xfae9da, 1.08);
      const sun = new THREE.DirectionalLight(0xfff5e8, 0.96);
      sun.position.set(2.4, 4.4, -4.6);
      const fill = new THREE.DirectionalLight(0xeef4ff, 0.42);
      fill.position.set(-2.6, 2.2, 3.2);
      scene.add(hemi, sun, fill);

      // Animation state machine (12 clips)
      const mixer = new THREE.AnimationMixer(model);
      const actions = {};
      const clipsByName = {};
      for (const clip of gltf.animations) {
        actions[clip.name] = mixer.clipAction(clip);
        clipsByName[clip.name] = clip;
      }

      const carryQuats = {
        bowl: sampleClipArmQuats(clipsByName.hold_eat, 0.12),
        pad: sampleClipArmQuats(clipsByName.hold_pad, 0.25),
        plush: sampleClipArmQuats(clipsByName.hold_eat, 0.10),
      };

      let currentName = null;
      let emoteName = null;
      let sitting = false;
      let jumping = false;
      let carriedKind = null; // null | 'bowl' | 'pad' | 'plush'
      let fishbowlPose = null; // null | 'sleep' | 'hold_pad' | 'think' | 'hold_eat'
      let carryClock = 0;
      let actionBurst = 0; // brief animated reaction when eating a bite or mashing controller!
      let faceOverride = null; // null = auto (beat-driven during gwiyomi), or 0..4 manual Nendoroid faceplate!

      function setFaceIndex(idxOrNull) {
        if (idxOrNull === null || idxOrNull === undefined) {
          faceOverride = null;
        } else {
          faceOverride = Math.max(0, Math.min(7, Math.round(Number(idxOrNull))));
        }
        applyFaceplateState();
      }

      // Full 277-frame reference-audited expression + natural two-eye blink timeline:
      // Returns { idx, mix: [leftEyeMix, rightEyeMix, mouthMix] } so untouched parts stay 100% native 4K UVMap!
      function gwiyomiFaceStateForTime(t) {
        if (t < 0.14)  return { idx: 5, mix: [1, 1, 1] }; // 0.00-0.14s: opening soft closed-eye blink (ref t=0.00s)
        if (t < 1.22)  return { idx: 1, mix: [0, 0, 1] }; // 0.14-1.22s "漂亮的": 4K open eyes + gentle closed smile 😊
        if (t < 1.92)  return { idx: 0, mix: [0, 0, 0] }; // 1.22-1.92s "御姐有…": 4K open eyes + open :D singing
        if (t < 2.60)  return { idx: 2, mix: [0, 0, 1] }; // 1.92-2.60s "杀气！": 4K wide-open eyes + compact singing mouth (ref ft_04)
        if (t < 2.74)  return { idx: 5, mix: [1, 1, 1] }; // 2.60-2.74s: natural two-eye blink settling from "杀气"
        if (t < 3.22)  return { idx: 1, mix: [0, 0, 1] }; // 2.74-3.22s "一百": open eyes + gentle closed smile 😊
        if (t < 3.84)  return { idx: 0, mix: [0, 0, 0] }; // 3.22-3.84s "块~": bright open :D
        if (t < 5.45)  return { idx: 3, mix: [1, 1, 1] }; // 3.84-5.45s "娘炮没兴趣！": deadpan half-lids + flat pout 😒
        if (t < 5.74)  return { idx: 1, mix: [0, 0, 1] }; // 5.45-5.74s: transition into gentle smile 😊
        if (t < 5.89)  return { idx: 5, mix: [1, 1, 1] }; // 5.74-5.89s: Blink #1 entering "快乐的基友" (ref ft_11)
        if (t < 6.82)  return { idx: 1, mix: [0, 0, 1] }; // 5.89-6.82s "快乐的": open eyes + sweet closed smile 😊
        if (t < 7.34)  return { idx: 0, mix: [0, 0, 0] }; // 6.82-7.34s "基友~": big open grin :D
        if (t < 7.88)  return { idx: 4, mix: [1, 1, 0] }; // 7.34-7.88s: crescent laughing eyes ^▽^ + 4K open :D (ref t_15)
        if (t < 8.28)  return { idx: 0, mix: [0, 0, 0] }; // 7.88-8.28s: eyes pop wide open :D (ref t_16)
        if (t < 8.41)  return { idx: 5, mix: [1, 1, 1] }; // 8.28-8.41s: Blink #2 tucking paws under chin for "在一起 #1"
        if (t < 9.46)  return { idx: 1, mix: [0, 0, 1] }; // 8.41-9.46s "在一起 #1 -> #2": wide puppy eyes + gentle smile 😊
        if (t < 9.57)  return { idx: 5, mix: [1, 1, 1] }; // 9.46-9.57s: Blink #3 quick flutter before "在一起 #3"
        if (t < 9.75)  return { idx: 1, mix: [0, 0, 1] }; // 9.57-9.75s: open puppy eyes between double-flutter
        if (t < 9.88)  return { idx: 5, mix: [1, 1, 1] }; // 9.75-9.88s: Blink #4 soft two-eye blink on "在一起 #3" (ref ft_18)
        if (t < 10.18) return { idx: 1, mix: [0, 0, 1] }; // 9.88-10.18s: big puppy eyes right before "YEAH!!" (ref t_20)
        if (t < 10.55) return { idx: 0, mix: [0, 0, 0] }; // 10.18-10.55s "YEAH!!": sparkling open eyes + :D grin
        if (t < 10.66) return { idx: 5, mix: [1, 1, 0] }; // 10.55-10.66s: Blink #5 upbeat two-eye blink keeping 4K open :D mouth!
        if (t < 11.14) return { idx: 0, mix: [0, 0, 0] }; // 10.66-11.14s "YEAH!!": sparkling open eyes + :D grin (ref t_22)
        if (t < 11.27) return { idx: 1, mix: [0, 0, 1] }; // 11.14-11.27s: arms lower, open eyes + sweet gentle smile 😊
        if (t < 11.40) return { idx: 5, mix: [1, 1, 1] }; // 11.27-11.40s: Blink #6 full two-eye ending blink (ref ft_21)
        return { idx: 1, mix: [0, 0, 1] };                // 11.40-11.47s: final open sparkling gentle smile 😊 (seamless loop!)
      }

      // Per-expression selective 4K part masks for manual setFaceIndex(0..7) QA & room UI:
      const PART_MIX_BY_FACE = [
        [0, 0, 0], // 0: 0_open_happy     (100% native 4K eyes + 4K mouth)
        [0, 0, 1], // 1: 1_open_gentle 😊 (100% native 4K open eyes, swap ONLY mouth!)
        [1, 1, 1], // 2: 2_sassy_sing     (manual QA shows fierce half-lids + compact singing mouth)
        [1, 1, 1], // 3: 3_deadpan_pout 😒
        [1, 1, 0], // 4: 4_crescent_laugh (swap both eyes, keep 100% native 4K open :D mouth!)
        [1, 1, 1], // 5: 5_soft_blink     (symmetric relaxed two-eye soft blink + gentle smile!)
        [1, 0, 1], // 6: 6_wink_smile 😉  (wink left eye, keep 100% native 4K right open eye, swap mouth!)
        [1, 1, 1], // 7: 7_smirk_cool 😏
      ];

      function applyFaceplateState() {
        if (!faceUniforms) return;
        if (faceOverride !== null) {
          faceUniforms.uFaceIndex.value = faceOverride;
          const pm = PART_MIX_BY_FACE[faceOverride] || [0, 0, 0];
          faceUniforms.uPartMix.value.set(pm[0], pm[1], pm[2]);
          return;
        }
        const gwAct = actions.gwiyomi;
        const gwActive = !!(gwAct && (currentName === 'gwiyomi' || (gwAct.isRunning() && gwAct.getEffectiveWeight() > 0.5)));
        if (gwActive) {
          const st = gwiyomiFaceStateForTime(gwAct.time);
          faceUniforms.uFaceIndex.value = st.idx;
          faceUniforms.uPartMix.value.set(st.mix[0], st.mix[1], st.mix[2]);
          return;
        }
        if (currentName === 'sleep') {
          faceUniforms.uFaceIndex.value = 5;
          faceUniforms.uPartMix.value.set(1.0, 1.0, 1.0);
          return;
        }
        // Natural periodic idle two-eye blink every 3.6s (0.13s duration) during normal room roaming
        const cyc = carryClock % 3.6;
        if (cyc >= 3.35 && cyc < 3.48) {
          faceUniforms.uFaceIndex.value = 5;
          faceUniforms.uPartMix.value.set(1.0, 1.0, 0.0);
        } else {
          faceUniforms.uFaceIndex.value = 0;
          faceUniforms.uPartMix.value.set(0.0, 0.0, 0.0);
        }
      }

      function play(name, { fade = 0.18, loopOnce = false, timeScale = 1.0 } = {}) {
        const next = actions[name];
        if (!next) return;
        if (currentName === name && !loopOnce) {
          next.timeScale = timeScale;
          return;
        }
        if (currentName === 'gwiyomi' && name !== 'gwiyomi') {
          if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.stopDanceMusic) {
            window.__ROOM_AUDIO.stopDanceMusic(0.22);
          }
        }
        const prev = currentName ? actions[currentName] : null;
        next.reset();
        next.enabled = true;
        next.timeScale = timeScale;
        next.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
        next.clampWhenFinished = loopOnce;
        next.play();
        if (prev && prev !== next) {
          next.crossFadeFrom(prev, fade, true);
        }
        currentName = name;
      }

      function resolveIdleClip() {
        if (sitting) return 'sit';
        if (carriedKind === 'bowl') return 'hold_eat';
        if (carriedKind === 'pad' || carriedKind === 'plush') return 'hold_pad';
        if (fishbowlPose && actions[fishbowlPose]) return fishbowlPose;
        return 'idle';
      }

      function setFishbowlPose(poseOrNull) {
        const next = (typeof poseOrNull === 'string' && actions[poseOrNull]) ? poseOrNull : null;
        if (fishbowlPose === next) {
          if (next && !sitting && !jumping && !carriedKind && !emoteName && currentName !== next) {
            play(next, { fade: 0.22, loopOnce: false, timeScale: 1.0 });
          }
          applyFaceplateState();
          return;
        }
        fishbowlPose = next;
        if (!sitting && !jumping && !carriedKind && !emoteName) {
          play(resolveIdleClip(), { fade: 0.24, loopOnce: false, timeScale: 1.0 });
        }
        applyFaceplateState();
      }

      mixer.addEventListener('finished', (e) => {
        if (e.action === actions.gwiyomi) {
          if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.stopDanceMusic) {
            window.__ROOM_AUDIO.stopDanceMusic(0.22);
          }
        }
        if (emoteName && e.action === actions[emoteName] && !LOOP_EMOTES.has(emoteName)) {
          emoteName = null;
          if (!jumping) play(resolveIdleClip(), { fade: 0.24 });
        }
      });

      play('idle', { fade: 0.01 });

      function setTransform(xB, yB, zB, yawRad, groundZ = 0) {
        root.position.set(xB, zB, -yB);
        root.rotation.y = Math.PI - yawRad;
        // Keep shadow pinned on surface underneath Dafeiyu & soften smoothly during jumps
        const air = Math.max(0, zB - groundZ);
        shadow.visible = root.visible && !sitting;
        const onRug = groundZ < .01 && Math.hypot(xB - 3.25, yB - 2.85) <= 1.70;
        shadow.position.set(xB, (onRug ? .009 : groundZ) + .003, -yB);
        const s = Math.max(0.55, 1.0 - air * 0.72);
        shadow.rotation.z = -yawRad;
        shadow.scale.setScalar(s);
        shadow.material.opacity = (shadow.userData.light ?? 1) * Math.max(0.25, 0.90 - air * 0.85);
      }

      function setVisible(v) {
        root.visible = !!v;
        shadow.visible = !!v && !sitting;
      }

      function setSitting(on) {
        sitting = !!on;
        emoteName = null;
        jumping = false;
        shadow.visible = root.visible && !sitting;
        play(resolveIdleClip(), { fade: 0.22 });
      }

      function setCarriedKind(kind) {
        carriedKind = kind || null;
        if (carriedKind) emoteName = null;
        if (!jumping) play(resolveIdleClip(), { fade: 0.20 });
      }

      function triggerActionBurst() {
        actionBurst = 1.0;
      }

      function triggerJump() {
        jumping = true;
        emoteName = null;
        play('jump', { fade: 0.08, loopOnce: true, timeScale: 1.15 });
      }

      function notifyLanded() {
        if (!jumping) return;
        jumping = false;
        play(resolveIdleClip(), { fade: 0.16 });
      }

      function setMoving(speedRatio) {
        if (sitting || jumping) return;
        if (speedRatio > 0.05) {
          emoteName = null;
          if (speedRatio > 1.38 && !carriedKind && actions.run) {
            play('run', { fade: 0.14, timeScale: 0.95 + 0.35 * Math.min(2.2, speedRatio) });
          } else {
            const ts = 1.30 + 0.85 * Math.min(2.2, speedRatio);
            play('walk', { fade: 0.14, timeScale: ts });
          }
        } else if (!emoteName) {
          play(resolveIdleClip(), { fade: 0.22, timeScale: 1.0 });
        }
      }

      function triggerEmote(name) {
        if (!actions[name]) return;
        if (emoteName === name && LOOP_EMOTES.has(name)) {
          emoteName = null;
          play(resolveIdleClip(), { fade: 0.22 });
          return;
        }
        emoteName = name;
        const isLoop = LOOP_EMOTES.has(name);
        play(name, { fade: 0.18, loopOnce: !isLoop, timeScale: 1.0 });
      }

      const _pL = new THREE.Vector3();
      const _pR = new THREE.Vector3();
      const _fwd = new THREE.Vector3();
      const _qDelta = new THREE.Quaternion();
      const _eulerTmp = new THREE.Euler();

      function update(dt) {
        mixer.update(dt);
        carryClock += dt;
        if (actionBurst > 0) actionBurst = Math.max(0, actionBurst - dt * 1.6);

        // Upper-body carry blend: when holding a prop while walking, jumping, or sitting in the nest/cushion,
        // keep both arms smoothly cradling the prop right in front of her tummy/chest!
        const needOverlay = carriedKind && currentName !== 'hold_eat' && currentName !== 'hold_pad';
        if (needOverlay) {
          const targetMap = carryQuats[carriedKind] || carryQuats.pad;
          for (const bn of ARM_BONES) {
            const bone = bonesByName[bn];
            const tq = targetMap[bn];
            if (bone && tq) {
              bone.quaternion.copy(tq);
            }
          }
        }

        // Extra excited jiggle on forearms when eating a bite or mashing controller (R)
        if (carriedKind && actionBurst > 0.01) {
          const wag = Math.sin(carryClock * 26.0) * 0.14 * actionBurst;
          const bL = bonesByName.forearm_L;
          const bR = bonesByName.forearm_R;
          if (bL) { _eulerTmp.set(wag, 0, wag * 0.5); _qDelta.setFromEuler(_eulerTmp); bL.quaternion.multiply(_qDelta); }
          if (bR) { _eulerTmp.set(-wag, 0, -wag * 0.5); _qDelta.setFromEuler(_eulerTmp); bR.quaternion.multiply(_qDelta); }
        }

        // Update zero-deformation Nendoroid 2D faceplate switcher
        applyFaceplateState();
      }

      // Compute live world-space midpoint between hand_L and hand_R for snug two-handed prop attachment
      function getHandsAnchor(outPos, outQuat, { forward = 0.030, up = 0.005 } = {}) {
        root.updateMatrixWorld(true);
        const hL = bonesByName.hand_L;
        const hR = bonesByName.hand_R;
        if (hL && hR) {
          hL.getWorldPosition(_pL);
          hR.getWorldPosition(_pR);
          outPos.copy(_pL).add(_pR).multiplyScalar(0.5);
        } else {
          outPos.copy(root.position);
          outPos.y += sitting ? 0.22 : 0.26;
        }
        _fwd.set(0, 0, 1).applyQuaternion(root.quaternion);
        outPos.addScaledVector(_fwd, forward);
        outPos.y += up;
        outQuat.copy(root.quaternion);
        return outPos;
      }

      return {
        root,
        model,
        shadow,
        actions,
        bonesByName,
        morphMeshes,
        lights: { hemi, sun, fill },
        setTransform,
        setVisible,
        setSitting,
        setCarriedKind,
        triggerActionBurst,
        triggerJump,
        notifyLanded,
        setMoving,
        triggerEmote,
        setFaceIndex,
        setFishbowlPose,
        getHandsAnchor,
        getActionTime: (name) => (actions[name] ? actions[name].time : 0),
        update,
        get faceIndex() { return faceUniforms ? faceUniforms.uFaceIndex.value : 0; },
        get sitting() { return sitting; },
        get jumping() { return jumping; },
        get carriedKind() { return carriedKind; },
        get fishbowlPose() { return fishbowlPose; },
        get currentAction() { return currentName; },
      };
    }

    return { shadePearlD, createDafeiyuAvatar, CHAR_HEIGHT };
  };
})();
