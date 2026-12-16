// Sea Salt Cottage — Real-Time Lighting, Procedural PBR Detail Textures, Window Gobo,
// Water-Wave Caustics, Volumetric Sunbeams, Dust Motes & Pre-AgX HDR Halation Bloom
(function () {
  'use strict';
  window.__t667u_mods['js/room_fx.js'] = function () {
    const THREE = window.__t667u_req('vendor/three/three.module.js');

    // =========================================================================
    // 1. 4 Curated Atmosphere & Lighting Presets
    // =========================================================================
    const MOOD_PRESETS = [
      {
        key: 'day',
        shortName: '海盐晴昼',
        icon: '☀️', dockLabel: '晴昼',
        btnLabel: '☀️ 光影：海盐晴昼 (G)',
        toast: '☀️ 海盐晴昼',
        sunDir: [0.318, 0.42, -0.85],
        sunColor: [1.65, 1.46, 1.18],
        sunIntensity: 0.68,
        bakedScale: 0.515,
        bakedTint: [0.92, 0.98, 1.08],
        giContrast: 0.16,
        specGain: 0.87,
        windowSpecColor: [0.86, 1.08, 1.34],
        windowSpecGain: 0.55,
        bulbGlow: 0.06,
        caustics: 0.0,
        e09Glow: 0.08,
        beamIntensity: 0.09,
        beamColor: [1.20, 1.10, 0.94],
        dustIntensity: 0.72,
        dustColor: [1.28, 1.20, 1.02],
        bloomThreshold: 1.16,
        bloomStrength: 0.18,
        halationTint: [1.06, 0.99, 0.92],
        vignette: 0.15,
        furGainMul: 0.88,
        furTintMul: [1.00, 1.00, 1.02],
        haloCoreMul: 0.92,
        haloTailMul: 0.92,
        colour: { exposureBoost: 1.02, hsvSat: 1.26, liftScale: [1.0, 1.0, 1.0], gainScale: [1.0, 1.0, 1.0] },
        exterior: {
          skyTint: [0.64, 0.86, 1.06],
          horizonGlow: [1.15, 0.98, 0.80, 0.12],
          seaTint: [0.48, 0.89, 1.02],
          glintTint: [1.98, 2.02, 2.08],
          glintGain: 0.62,
        },
        charLights: {
          hemiSky: 0xeaf4ff, hemiGround: 0xf7dfce, hemiInt: .884,
          sunColor: 0xffedcc, sunInt: 1.81,
          fillColor: 0xd8eaff, fillInt: .786,
          contactShadowOp: 0.40,
        },
      },
      {
        key: 'sunset',
        shortName: '琥珀落日',
        icon: '🌇', dockLabel: '落日',
        btnLabel: '🌇 光影：琥珀落日 (G)',
        toast: '🌇 琥珀落日',
        sunDir: [-0.064, 0.19, -0.98],
        sunColor: [2.35, 1.24, 0.52],
        sunIntensity: 0.78,
        bakedScale: 0.45,
        bakedTint: [0.72, 0.82, 1.12],
        giContrast: 0.24,
        specGain: 1.28,
        windowSpecColor: [1.55, 0.94, 0.54],
        windowSpecGain: 0.54,
        bulbGlow: 0.24,
        caustics: 0.0,
        e09Glow: 0.24,
        beamIntensity: 0.15,
        beamColor: [1.62, 0.98, 0.46],
        dustIntensity: 1.12,
        dustColor: [1.72, 1.18, 0.60],
        bloomThreshold: 1.06,
        bloomStrength: 0.27,
        halationTint: [1.18, 0.94, 0.76],
        vignette: 0.22,
        furGainMul: 0.80,
        furTintMul: [1.05, 0.95, 0.88],
        haloCoreMul: 1.28,
        haloTailMul: 1.38,
        colour: { exposureBoost: 1.01, hsvSat: 1.28, liftScale: [0.99, 0.99, 1.01], gainScale: [1.04, 0.99, 0.95] },
        exterior: {
          skyTint: [0.62, 0.34, 0.52],
          horizonGlow: [1.8, 0.67, 0.22, 0.6],
          seaTint: [0.76, 0.46, 0.48],
          glintTint: [2.75, 1.68, 0.80],
          glintGain: 0.98,
        },
        charLights: {
          hemiSky: 0xc5d6ff, hemiGround: 0xf0be96, hemiInt: 0.74,
          sunColor: 0xffb462, sunInt: 1.97,
          fillColor: 0x9ab6f5, fillInt: 0.45,
          contactShadowOp: 0.34,
        },
      },
      {
        key: 'night',
        shortName: '水波夜灯',
        icon: '🌊', dockLabel: '夜灯',
        btnLabel: '🌊 光影：水波夜灯 (G)',
        toast: '🌊 水波夜灯',
        sunDir: [0.043, 0.24, -0.97],
        sunColor: [0.46, 0.74, 1.35],
        sunIntensity: 0.16,
        bakedScale: 0.22,
        bakedTint: [0.54, 0.72, 1.22],
        giContrast: 0.26,
        specGain: 1.22,
        windowSpecColor: [0.24, 0.48, 0.96],
        windowSpecGain: 0.38,
        bulbGlow: 0.38,
        caustics: 1.05,
        e09Glow: 3.40,
        beamIntensity: 0.04,
        beamColor: [0.38, 0.76, 1.38],
        dustIntensity: 0.98,
        dustColor: [0.68, 1.24, 1.60],
        bloomThreshold: 0.88,
        bloomStrength: 0.30,
        halationTint: [0.88, 1.02, 1.18],
        vignette: 0.28,
        furGainMul: 0.42,
        furTintMul: [0.84, 0.94, 1.12],
        haloCoreMul: 1.75,
        haloTailMul: 1.95,
        colour: { exposureBoost: 1.02, hsvSat: 1.18, liftScale: [0.96, 0.98, 1.04], gainScale: [0.96, 1.00, 1.08] },
        exterior: {
          skyTint: [0.028, 0.075, 0.21],
          horizonGlow: [0.16, 0.36, 0.72, 0.28],
          seaTint: [0.038, 0.13, 0.28],
          glintTint: [1.05, 1.55, 2.35],
          glintGain: 0.86,
        },
        charLights: {
          hemiSky: 0x6c9ee8, hemiGround: 0xffc894, hemiInt: 0.72,
          sunColor: 0x9ed4ff, sunInt: 0.76,
          fillColor: 0xffc482, fillInt: 0.58,
          contactShadowOp: 0.62,
        },
      },
      {
        key: 'soft',
        shortName: '柔光原韵',
        icon: '☁️', dockLabel: '柔光',
        btnLabel: '☁️ 光影：柔光原韵 (G)',
        toast: '☁️ 柔光原韵',
        sunDir: [0.20, 0.62, -0.758],
        sunColor: [1.20, 1.15, 1.06],
        sunIntensity: 0.16,
        bakedScale: 0.81,
        bakedTint: [1.0, 1.0, 1.0],
        giContrast: 0.06,
        specGain: 0.75,
        windowSpecColor: [0.92, 1.02, 1.15],
        windowSpecGain: 0.22,
        bulbGlow: 0.04,
        caustics: 0.0,
        e09Glow: 0.04,
        beamIntensity: 0.0,
        beamColor: [1.0, 1.0, 1.0],
        dustIntensity: 0.25,
        dustColor: [1.1, 1.08, 1.04],
        bloomThreshold: 1.28,
        bloomStrength: 0.09,
        halationTint: [1.02, 1.00, 0.98],
        vignette: 0.07,
        furGainMul: 0.98,
        furTintMul: [1.0, 1.0, 1.0],
        haloCoreMul: 1.0,
        haloTailMul: 1.0,
        colour: { exposureBoost: 1.00, hsvSat: 1.28, liftScale: [1.0, 1.0, 1.0], gainScale: [1.0, 1.0, 1.0] },
        exterior: {
          skyTint: [0.87, 0.92, 0.96],
          horizonGlow: [1.0, 0.92, 0.82, 0.0],
          seaTint: [0.72, 0.91, 0.98],
          glintTint: [1.75, 1.88, 1.98],
          glintGain: 0.48,
        },
        charLights: {
          hemiSky: 0xf2f7ff, hemiGround: 0xfae9da, hemiInt: 1.06,
          sunColor: 0xfff5e8, sunInt: 0.92,
          fillColor: 0xeef4ff, fillInt: 0.42,
          contactShadowOp: 0.72,
        },
      },
    ];

    // =========================================================================
    // 2. Deterministic Seamless Procedural PBR Detail Textures (< 25 ms)
    // =========================================================================
    function hash2i(ix, iy, seed) {
      let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) >>> 0;
      n = Math.imul(n, 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }

    function tileValueNoise(u, v, px, py, seed) {
      const fx = u * px;
      const fy = v * py;
      const ix0 = ((Math.floor(fx) % px) + px) % px;
      const iy0 = ((Math.floor(fy) % py) + py) % py;
      const ix1 = (ix0 + 1) % px;
      const iy1 = (iy0 + 1) % py;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const sx = tx * tx * (3.0 - 2.0 * tx);
      const sy = ty * ty * (3.0 - 2.0 * ty);
      const a = hash2i(ix0, iy0, seed);
      const b = hash2i(ix1, iy0, seed);
      const c = hash2i(ix0, iy1, seed);
      const d = hash2i(ix1, iy1, seed);
      return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    }

    function packDetailTexture(size, heightArr, roughArr, aoArr, normalStrength, maxAniso) {
      const data = new Uint8Array(size * size * 4);
      const mask = size - 1;
      for (let y = 0; y < size; y++) {
        const ym = (y - 1) & mask;
        const yp = (y + 1) & mask;
        for (let x = 0; x < size; x++) {
          const xm = (x - 1) & mask;
          const xp = (x + 1) & mask;
          const dx = (heightArr[y * size + xp] - heightArr[y * size + xm]) * normalStrength;
          const dy = (heightArr[yp * size + x] - heightArr[ym * size + x]) * normalStrength;
          const invL = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
          const nx = -dx * invL;
          const ny = -dy * invL;
          const i = (y * size + x) * 4;
          data[i]     = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
          data[i + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
          data[i + 2] = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, roughArr[y * size + x])) * 255)));
          data[i + 3] = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, aoArr[y * size + x])) * 255)));
        }
      }
      const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.NoColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      return tex;
    }

    function generateProceduralTextures(maxAniso) {
      const TWO_PI = Math.PI * 2.0;

      // 1) Oak Wood Planks & Fine Satin Wood Grain (512x512)
      const S_W = 512;
      const hW = new Float32Array(S_W * S_W);
      const rW = new Float32Array(S_W * S_W);
      const aW = new Float32Array(S_W * S_W);
      // One seamless, uncut veneer. The atlas already contains the board joints.
      // RG holds the grain gradient, B satin roughness and A the actual fibre tone.
      for (let y = 0; y < S_W; y++) {
        const v = y / S_W;
        for (let x = 0; x < S_W; x++) {
          const u = x / S_W;
          const curl = tileValueNoise(u,v,3,6,11)-.5;
          const flame = tileValueNoise(u,v,5,14,17)-.5;
          const coord = v + curl*.052 + flame*.014;
          const strip = tileValueNoise(u,coord,6,88,37);
          const fine = tileValueNoise(u,coord,17,222,53);
          const pore = Math.pow(tileValueNoise(u,coord,47,184,71),4);
          const late = Math.pow(.5+.5*Math.cos(TWO_PI*(coord*33 + strip*.25)),4);
          const grain = .59+.38*(strip-.5)+.19*(fine-.5)+.14*flame-.119*late-.18*pore;
          const i = y*S_W+x;
          hW[i] = .28*grain-.105*pore;
          rW[i] = .44-.18*strip+.17*pore+.065*late;
          aW[i] = grain;
        }
      }
      const texWood = packDetailTexture(S_W,hW,rW,aW,1.65,maxAniso);

      // A paired loop stitch with slubs at a second scale. The thread height,
      // nap and roughness filter together in the mip chain.
      const S_F=256, hF=new Float32Array(S_F*S_F), rF=hF.slice(), aF=hF.slice();
      for(let y=0;y<S_F;y++) for(let x=0;x<S_F;x++){
        const u=x/S_F, v=y/S_F;
        const nap=tileValueNoise(u,v,9,13,101);
        const slub=tileValueNoise(u,v,24,32,131);
        const fleck=tileValueNoise(u,v,104,117,157);
        const warp=u*32+(slub-.5)*.26;
        const row=v*29+.22*Math.cos(warp*TWO_PI)+(nap-.5)*.45;
        const loop=.5+.5*Math.cos(TWO_PI*row);
        const strand=.5+.5*Math.cos(TWO_PI*(warp+.145*loop));
        const stitch=loop*.45+strand*.37+slub*.18;
        const i=y*S_F+x;
        hF[i]=.35*stitch+.22*fleck+.3*nap;
        rF[i]=.68+.17*(1.-stitch)+.105*fleck;
        aF[i]=.47+.37*stitch+.22*nap+.16*(fleck-.5);
      }
      const texFabric=packDetailTexture(S_F,hF,rF,aF,2.15,maxAniso);

      // 3) Architectural Limewash / Eggshell Wall Plaster (512x512)
      const S_P = 256;
      const hP = new Float32Array(S_P * S_P);
      const rP = new Float32Array(S_P * S_P);
      const aP = new Float32Array(S_P * S_P);
      for (let y = 0; y < S_P; y++) {
        const v = y / S_P;
        for (let x = 0; x < S_P; x++) {
          const u = x / S_P;
          const n1 = tileValueNoise(u, v, 8, 8, 211);
          const n2 = tileValueNoise(u, v, 20, 20, 223);
          const n3 = tileValueNoise(u, v, 48, 48, 239);
          const n4 = tileValueNoise(u, v, 96, 96, 251);
          const h = n1 * 0.34 + n2 * 0.30 + n3 * 0.22 + n4 * 0.14;
          const idx = y * S_P + x;
          hP[idx] = h;
          rP[idx] = 0.68 + (1.0 - n2) * 0.14 + n4 * 0.05;
          aP[idx] = 0.94 + h * 0.06;
        }
      }
      const texPlaster = packDetailTexture(S_P, hP, rP, aP, 1.8, maxAniso);

      // 4) Hand-Thrown Sea-Salt Ceramic Glaze (256x256)
      const S_C = 256;
      const hC = new Float32Array(S_C * S_C);
      const rC = new Float32Array(S_C * S_C);
      const aC = new Float32Array(S_C * S_C);
      for (let y = 0; y < S_C; y++) {
        const v = y / S_C;
        for (let x = 0; x < S_C; x++) {
          const u = x / S_C;
          const n1 = tileValueNoise(u, v, 8, 16, 307);
          const n2 = tileValueNoise(u, v, 16, 32, 313);
          const h = n1 * 0.65 + n2 * 0.35;
          const idx = y * S_C + x;
          hC[idx] = h;
          rC[idx] = 0.16 + n2 * 0.08;
          aC[idx] = 0.98 + h * 0.02;
        }
      }
      const texCeramic = packDetailTexture(S_C, hC, rC, aC, 0.9, maxAniso);

      // 1x1 white fallback shadow texture (safe before frame 0 renders sun.shadow.map)
      const whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
      whiteTex.minFilter = THREE.NearestFilter;
      whiteTex.magFilter = THREE.NearestFilter;
      whiteTex.needsUpdate = true;

      return { texWood, texFabric, texPlaster, texCeramic, whiteTex };
    }

    // =========================================================================
    // 3. Shared GLSL3 PBR + Window Gobo + 9-Tap Soft Shadow + Caustics Chunk
    // =========================================================================
    const ROOM_FX_GLSL = /* glsl */`
      uniform sampler2D uTexWood, uTexFabric, uTexPlaster, uTexCeramic, uSunShadowMap;
      uniform mat4 uSunShadowMatrix;
      uniform vec3 uSunDir, uSunColor, uBakedTint, uWindowSpecColor;
      uniform vec3 uOwnerPos, uVisitorPos;
      float floorContact(vec3 p, vec3 foot, vec2 size) {
        vec2 d=(p.xz-foot.xz)/size;
        return (1.-smoothstep(.05,1.12,dot(d,d)))*(1.-smoothstep(.018,.35,abs(foot.y-p.y)));
      }
      uniform float uSunIntensity, uBakedScale, uGiContrast, uSpecGain, uWindowSpecGain;
      uniform float uHasShadow, uShadowMapSize, uShadowRadius;
      uniform float uBulbGlow, uCaustics, uE09Glow, uTvGlow, uTime;

      float fxHash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec4 sampleTriplanar(sampler2D tex, vec3 P, vec3 N, float scale) {
        vec3 w = pow(abs(N), vec3(4.0));
        w /= max(w.x + w.y + w.z, 1e-4);
        vec4 cx = texture(tex, P.zy * scale);
        vec4 cy = texture(tex, P.xz * scale);
        vec4 cz = texture(tex, P.xy * scale);
        return cx * w.x + cy * w.y + cz * w.z;
      }

      vec3 perturbNormalWorld(vec3 N, vec2 dRG, float strength) {
        vec2 g = (dRG * 2.0 - 1.0) * strength;
        vec3 up = abs(N.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 T = normalize(cross(up, N));
        vec3 B = cross(N, T);
        return normalize(N + T * g.x + B * g.y);
      }

      // Exact analytic North panoramic window gobo (A01-01 frame, A01-02 3 mullions at x=1.65/3.30/4.95,
      // A01-05 upper vent transoms at y=2.23 on W/E bays, A02-04 gathered sheer curtains at W/E edges)
      float evalWindowGobo(vec3 P, vec3 sunDir) {
        if (sunDir.z > -0.05) return 0.0;
        if (P.z <= -5.40) return 1.0;
        float tWin = (-5.42 - P.z) / sunDir.z;
        if (tWin < 0.0) return 1.0;
        vec2 wXY = P.xy + sunDir.xy * tWin;
        float pen = 0.009 + 0.016 * min(tWin, 7.2);

        // Outer panoramic opening x in [0.06, 6.54], y in [0.06, 2.74]
        float openX = smoothstep(0.05 - pen, 0.08 + pen, wXY.x) * (1.0 - smoothstep(6.52 - pen, 6.55 + pen, wXY.x));
        float openY = smoothstep(0.04 - pen, 0.08 + pen, wXY.y) * (1.0 - smoothstep(2.71 - pen, 2.75 + pen, wXY.y));
        float mask = openX * openY;
        if (mask < 0.001) return 0.0;

        // 3 vertical mullions (A01-02)
        float m1 = smoothstep(max(0.004, 0.026 - pen * 0.35), 0.030 + pen, abs(wXY.x - 1.65));
        float m2 = smoothstep(max(0.004, 0.026 - pen * 0.35), 0.030 + pen, abs(wXY.x - 3.30));
        float m3 = smoothstep(max(0.004, 0.026 - pen * 0.35), 0.030 + pen, abs(wXY.x - 4.95));
        // As the source grows in the penumbra the centre ray is only
        // partly blocked. Keep the shadow locked to the casing in metres.
        mask *= mix(m1*m2*m3, 1., .27*smoothstep(1.,6.,tWin));

        // Upper vent sash transoms at y=2.23 on W (x<1.65) and E (x>4.95) bays
        float outerBay = (1.0 - smoothstep(1.60, 1.68, wXY.x)) + smoothstep(4.92, 5.00, wXY.x);
        float transom = smoothstep(max(0.004, 0.024 - pen * 0.35), 0.028 + pen, abs(wXY.y - 2.23));
        mask *= mix(1.0, transom, clamp(outerBay, 0.0, 1.0));

        // Gathered translucent sheer curtains (A02-04 at z=-5.20, x<0.83 and x>5.77)
        float tCurt = (-5.20 - P.z) / sunDir.z;
        if (tCurt > 0.0) {
          float cx = P.x + sunDir.x * tCurt;
          float curtW = 1.0 - smoothstep(0.68, 0.88 + pen, cx);
          float curtE = smoothstep(5.72 - pen, 5.92, cx);
          float curt = clamp(curtW + curtE, 0.0, 1.0);
          if (curt > 0.001) {
            float pleat = .36 + .18 * sin(cx * 56. + wXY.y*1.36) * (1.-.75*smoothstep(.02,.11,pen));
            mask *= mix(1.0, pleat, curt);
          }
        }
        return clamp(mask, 0.0, 1.0);
      }

      // BasicShadowMap depth, fixed sun-space pattern. No screen-space dither.
      float sampleSunShadow(vec3 P, vec3 N0) {
        if (uHasShadow < 0.5) return 1.0;
        float ndl = max(dot(N0, uSunDir), 0.0);
        vec4 sc = uSunShadowMatrix * vec4(P + N0 * 0.009, 1.0);
        vec3 proj = sc.xyz / sc.w;
        if (proj.x <= 0.003 || proj.x >= 0.997 || proj.y <= 0.003 || proj.y >= 0.997 || proj.z <= 0.0 || proj.z >= 1.0) {
          return 1.0;
        }
        // Quadratic B-spline reconstruction at subtexel coordinates. Each
        // occluder softens according to its separation from the receiver.
        // The orthographic depth range is 14.5 m. Same nine reads at all DPRs.
        vec2 pos = proj.xy*uShadowMapSize-.5;
        vec2 cell = floor(pos+.5);
        vec2 f = pos-cell;
        vec2 left = .5*(.5-f)*(.5-f), right = .5*(.5+f)*(.5+f);
        vec3 wx=vec3(left.x,1.-left.x-right.x,right.x);
        vec3 wy=vec3(left.y,1.-left.y-right.y,right.y);
        float z = proj.z - (.00062+.00136*(1.-ndl));
        float vis=0., sharpen=0.;
        for (int j=0; j<3; j++) for (int i=0; i<3; i++) {
          vec2 uv=(cell+vec2(float(i),float(j))-.5)/uShadowMapSize;
          float depth=textureLod(uSunShadowMap,uv,0.).r;
          float gap=(z-depth)*14.5;
          float blocker=smoothstep(-.006,.006,gap);
          float contact=(1.-smoothstep(.0,.44,gap))*.32;
          float w=wx[i]*wy[j];
          sharpen += w*blocker*contact;
          vis += w*blocker;
        }
        return 1.-mix(clamp(vis,0.,1.),smoothstep(.08,.92,vis),min(1.,sharpen*9./uShadowRadius));
      }

      float ggxSpec(vec3 N, vec3 V, vec3 L, float rough, float F0) {
        float NdotL = max(dot(N, L), 0.0);
        float NdotV = max(dot(N, V), 0.001);
        if (NdotL <= 0.0) return 0.0;
        vec3 H = normalize(L + V);
        float NdotH = max(dot(N, H), 0.0);
        float VdotH = max(dot(V, H), 0.0);
        float a = max(rough * rough, 0.018);
        float a2 = a * a;
        float denom = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
        float D = a2 / max(3.14159265 * denom * denom, 1e-4);
        float F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
        float k = (rough + 1.0) * (rough + 1.0) * 0.125;
        float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
        return clamp((D * F * G) / max(4.0 * NdotV * NdotL, 0.01), 0.0, 6.0) * NdotL;
      }

      // Dual-layer animated optical water-ripple caustics radiating from E09 mood lamp
      float evalWaterCaustic(vec2 uv, float t) {
        vec2 p = uv * 2.15;
        vec2 q = vec2(
          sin(p.x * 1.45 + t * 0.92 + cos(p.y * 1.25 - t * 0.68)),
          cos(p.y * 1.55 - t * 0.84 + sin(p.x * 1.35 + t * 0.74))
        );
        vec2 r = vec2(
          sin(p.x * 2.55 - q.y * 1.65 + t * 1.18),
          cos(p.y * 2.45 + q.x * 1.65 - t * 1.06)
        );
        float ridge1 = 1.0 - abs(sin(p.x + q.x * 1.35 + t * 0.65) + cos(p.y + q.y * 1.35 - t * 0.55)) * 0.5;
        float ridge2 = 1.0 - abs(sin(p.x * 1.65 - r.x * 1.15 - t * 0.82) + cos(p.y * 1.55 + r.y * 1.15 + t * 0.72)) * 0.5;
        return pow(clamp(ridge1, 0.0, 1.0), 3.4) * 0.78 + pow(clamp(ridge2, 0.0, 1.0), 4.2) * 0.68;
      }

      vec3 shadeRoomSurface(vec3 alb, vec3 rawGI, vec3 addLight, vec3 P, vec3 rawN, vec2 vUv, float matKind) {
        vec3 N0 = normalize(rawN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = normalize(cameraPosition - P);

        // 1) Procedural micro-detail normal, roughness & micro-AO by material group
        vec4 det = vec4(0.5, 0.5, 0.75, 1.0);
        float nrmStrength = 0.14;
        float rough = 0.72;
        float F0 = 0.035;
        bool isWoodSurf = false;

        if (matKind > 0.5 && matKind < 1.5) {
          // A03: one 210 mm board spans ~64.85 texels in the 2048 px atlas.
          // Preserve its actual end joints. Change cut and finish across each plank.
          float across = (P.x+.001)/.210;
          float board = floor(across);
          float local = fract(across);
          float joint = min(local, 1.-local);
          float plank = fxHash12(vec2(board,7.1));
          vec2 uv = vec2(-P.z*.515 + .64*plank, (P.x+.07*plank)*1.11 + plank);
          det = texture(uTexWood,uv);
          float grain=det.a-.51;
          float bevel=1.-smoothstep(.001,.009+fwidth(P.x),joint*.21);
          vec3 cut=mix(vec3(.76,.64,.51),vec3(1.08,.99,.87),plank);
          alb*=cut*(1.+.77*grain)*(1.-.28*bevel);
          det.g+=bevel*(local<.5?-.26:.26);
          nrmStrength=.16;
          rough=clamp(det.b+.115*(plank-.5)+.20*bevel,.26,.68);
          F0=.047;
          isWoodSurf=true;
        } else if (matKind > 1.5 && matKind < 2.5) {
          // furniture (distinguish warm oak boards vs sea-salt/cream/navy painted surfaces)
          float warmth = alb.r - alb.b;
          if (warmth > 0.055 && alb.r > 0.12) {
            // A continuous cut along the long side of the tea table, never planks.
            if(abs(N0.y)>.76) det=texture(uTexWood,P.xz*vec2(.92,1.86));
            else det=sampleTriplanar(uTexWood,P,N0,1.31);
            alb*=vec3(1.,.90,.79)*(.59+.84*det.a);
            nrmStrength=.115;
            rough=clamp(det.b-.037,.25,.55);
            F0=.054;
            isWoodSurf=true;
          } else {
            det = sampleTriplanar(uTexPlaster, P, N0, 3.6);
            nrmStrength = 0.09;
            rough = mix(0.42, 0.62, det.b);
            F0 = 0.036;
          }
        } else if (matKind > 2.5 && matKind < 3.5) {
          // soft (whale nest sofa, pillows, cushions, wave rug)
          bool rug=P.y<.013;
          det=rug ? texture(uTexFabric,P.xz*vec2(3.15,2.76)) :
                    sampleTriplanar(uTexFabric,P,N0,3.71);
          float pile=det.a-.75;
          float blue=smoothstep(.02,.21,alb.b-alb.r);
          alb*=mix(vec3(1.05,.97,.88),vec3(.69,.91,1.08),blue);
          alb*=1.+pile*(rug?1.05:1.24);
          if(!rug && P.y<.43 && P.z< -2.1 && P.z> -4.1) {
            vec2 d=(P.xz-vec2(3.25,-3.04))/vec2(1.075,.78);
            float pinch=length(d);
            float seam=1.-smoothstep(.018,.17,abs(pinch-.93));
            float fold=sin(d.x*41.+d.y*19.+cos(d.y*31.)*.89);
            alb*=(1.-.29*seam)*(1.+.113*fold*seam);
            det.r+=.113*fold*seam;
          }
          nrmStrength = rug?.20:.187;
          rough=det.b;
          F0=.024;
        } else if (matKind > 3.5 && matKind < 4.5) {
          // props (object-locked UV so carried rice bowl/gamepad never swims!)
          det = texture(uTexCeramic, vUv * 18.0);
          nrmStrength = 0.10;
          rough = mix(0.19, 0.32, det.b);
          F0 = 0.048;
        } else if (matKind > 4.5 && matKind < 5.5) {
          // decal (murals, prints, stickers, TV bezel)
          det = sampleTriplanar(uTexPlaster, P, N0, 3.2);
          nrmStrength = 0.05;
          rough = 0.56;
          F0 = 0.032;
        } else if (matKind > 5.5) {
          // sheer curtains (A02-04)
          det = sampleTriplanar(uTexFabric, P, N0, 5.2);
          nrmStrength = 0.18;
          rough = 0.84;
          F0 = 0.020;
        } else {
          // shell (walls, ceiling, skirting, window frame A01)
          bool isWinFrame = (P.z < -5.34);
          det = sampleTriplanar(uTexPlaster, P, N0, 2.2);
          if(!isWinFrame && abs(N0.y)<.1 && P.y<.549 && (P.z>-.005||P.x<.003||P.x>6.597)) {
            float plank=abs(fract((abs(N0.z)>.5?P.x:P.z)*6.5)-.5);
            float groove=smoothstep(.462,.503,plank);
            alb=mix(vec3(.367,.65,.78),vec3(.144,.365,.505),groove);
            alb*=.77+.24*det.a;
          }
          nrmStrength = isWinFrame ? 0.06 : 0.13;
          rough = isWinFrame ? 0.36 : mix(0.70, 0.88, det.b);
          F0 = isWinFrame ? 0.044 : 0.028;
        }

        vec3 N = perturbNormalWorld(N0, det.rg, nrmStrength);
        // Packed A on wood is fibre tone, not a second layer of baked occlusion.
        float microAO = isWoodSurf ? .985 : mix(1.,det.a,.68);

        // 2) Baked GI contrast recovery + architectural corner/floor/ceiling contact AO
        float giLuma = max(dot(rawGI, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
        float contrastExp = (matKind < 0.5) ? (uGiContrast * 0.55) : uGiContrast;
        float giCurve = pow(clamp(giLuma / 0.56, 0.24, 1.38), contrastExp);
        vec3 giLight = rawGI * giCurve * uBakedScale * uBakedTint;

        // The sqrt light atlas includes the original bright daytime fill.
        // Reserve headroom for the live key. Keep cool sky bounce on the
        // shadow side and warm reflected oak on downward-facing surfaces.
        float key=smoothstep(.17,.63,uSunIntensity);
        float lowSun=1.-smoothstep(.16,.406,uSunDir.y);
        float night=min(1.,uCaustics);
        float sky=.5-.5*N0.z;
        float openSide=smoothstep(.38,5.25,-P.z);
        vec3 bounce=mix(vec3(.365,.475,.70),vec3(.53,.68,.87),sky*openSide);
        bounce+=vec3(.12,.048,.007)*max(0.,-N0.y);
        giLight *= mix(vec3(.90+.11*sky),bounce,key);
        giLight *= mix(vec3(1.),vec3(.66,.80,.94),night);
        float roomAO = 1.0;
        if (matKind < 1.5) {
          float notWindow = smoothstep(-5.34, -4.95, P.z);
          float floorC = smoothstep(0.0, 0.18, P.y);
          float ceilC = smoothstep(0.0, 0.22, max(2.80 - P.y, 0.0));
          float westC = smoothstep(0.0, 0.24, P.x);
          float eastC = smoothstep(0.0, 0.24, max(6.60 - P.x, 0.0));
          float southC = smoothstep(0.0, 0.24, max(-P.z, 0.0));
          float cornerCount = (1.0 - floorC) + (1.0 - ceilC) + (1.0 - westC) + (1.0 - eastC) + (1.0 - southC);
          // Darken multi-plane room edges (wall-floor, wall-ceiling, wall-wall corners) softly
          float edgeOcc = clamp(cornerCount - 0.85, 0.0, 1.4);
          roomAO = mix(1.0, 1.0 - 0.16 * edgeOcc, notWindow);
        }

        // Wide, indirect occlusion under the nest, low table and feet. Distance in metres.
        if (P.y < .014 && N0.y>.5) {
          vec2 table = abs(P.xz-vec2(3.05,-1.55));
          float leg = length(table-vec2(.426,.242));
          float under = length(max(table-vec2(.39,.20),0.));
          float rim = length((P.xz-vec2(3.25,-3.04))/vec2(1.24,.87));
          roomAO *= (.49+.51*smoothstep(.91,1.12,rim)) * (.61+.39*smoothstep(.0,.34,under))
                  * (.34+.66*smoothstep(.025,.093,leg));
        }
        vec3 col = alb * (giLight * microAO + addLight);

        // Subtle tactile albedo micro-contrast on wood planks & fabric weave
        if (isWoodSurf) {
          col *= .955+.093*det.a;
        } else if (matKind > 2.5 && matKind < 3.5) {
          col *= .84+.185*det.a;
        }

        // 3) Real-Time Direct North Panoramic Window Sunlight + Mullion Gobo + 9-Tap Soft Shadow
        float gobo = evalWindowGobo(P, uSunDir);
        float shadowVis = (gobo > 0.002 && uSunIntensity > 0.005) ? sampleSunShadow(P, N0) : 1.0;
        float sunVis = gobo * shadowVis;
        // Concentrate low sunlight on the floor without burning vertical faces.
        float horizontal=max(0.,N0.y);
        float strength=1.+key*(.29+horizontal*(.57+lowSun*1.47))+
                       night*(.8+horizontal);
        float NdotL = max(dot(N, uSunDir), 0.0);
        float wrapL = max((dot(N, uSunDir) + 0.22) / 1.22, 0.0);
        float diffFactor = (matKind > 2.5 && matKind < 3.5) ? mix(NdotL, wrapL, 0.45) : NdotL;
        if (matKind > 5.5) {
          // Backlit translucent sheer curtains glow softly when sunlit from outside
          float backLit = clamp(0.45 + 0.55 * abs(dot(N0, uSunDir)), 0.0, 1.0);
          col += alb * uSunColor * (uSunIntensity * 0.82 * backLit);
        } else if (uSunIntensity > 0.002) {
          col += alb * microAO * uSunColor * (uSunIntensity * strength * diffFactor * sunVis);
          // Direct Sun GGX Specular highlight (floor planks, oak tops, ceramic props, window frames)
          float specMask = (matKind > 2.5 && matKind < 3.5) ? 0.08 : (matKind < 0.5 && P.z > -5.34 ? 0.14 : 1.0);
          float spec = ggxSpec(N, V, uSunDir, rough, F0) * uSpecGain * specMask;
          col += uSunColor * (uSunIntensity * min(1.6,spec*1.43) * sunVis * mix(0.45, 1.0, det.a));
        }

        // 4) Grazing-Angle North Window Sky/Ocean Area Reflection (Oak Floor & Horizontal Furniture Tops)
        if ((matKind > 0.5 && matKind < 1.5) || (matKind > 1.5 && matKind < 2.5 && N0.y > 0.65 && isWoodSurf)) {
          vec3 R = reflect(-V, N);
          if (R.z < -0.04) {
            float tRef = (-5.42 - P.z) / R.z;
            if (tRef > 0.0) {
              vec2 rXY = P.xy + R.xy * tRef;
              float blurW = 0.12 + rough * 0.42 * clamp(tRef * 0.22, 0.15, 1.8);
              float inWin = smoothstep(-blurW, blurW, rXY.x - 0.08) * (1.0 - smoothstep(-blurW, blurW, rXY.x - 6.52))
                          * smoothstep(-blurW, blurW, rXY.y - 0.08) * (1.0 - smoothstep(-blurW, blurW, rXY.y - 2.72));
              // Soft mullion breaks in floor reflection
              float mRef = smoothstep(0.01, 0.06 + rough * 0.10, abs(rXY.x - 1.65))
                         * smoothstep(0.01, 0.06 + rough * 0.10, abs(rXY.x - 3.30))
                         * smoothstep(0.01, 0.06 + rough * 0.10, abs(rXY.x - 4.95));
              float fres = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 3.2);
              float smoothFactor = (1.-rough)*(1.-rough)*1.67;
              float skyGrad = mix(0.68, 1.22, clamp(rXY.y / 2.6, 0.0, 1.0));
              // Attenuate reflection slightly inside cast shadows for crisp grounding
              float reflOcc = mix(0.42, 1.0, shadowVis) * clamp(giLuma * 1.45, 0.18, 1.0);
              col += uWindowSpecColor * (uWindowSpecGain * fres * smoothFactor * inWin * mix(0.55, 1.0, mRef) * skyGrad * reflOcc * uSpecGain);
            }
          }
        }

        if(P.y<.018 && N0.y>.5){
          // Grounded characters, kick boards and console. The drop-off releases during a jump.
          float contact=.52*floorContact(P,uVisitorPos,vec2(.19,.118))
                       +.55*floorContact(P,uOwnerPos,vec2(.164,.114));
          float cab=(1.-smoothstep(.53,.81,P.x))*smoothstep(-4.30,-4.0,P.z)*(1.-smoothstep(-.32,-.17,P.z));
          float shelf=(1.-smoothstep(-4.83,-4.53,P.z))*(1.-smoothstep(1.93,2.15,P.x));
          col*=1.-clamp(contact+.445*max(cab,shelf),0.,.66);
        } else if(matKind>1.5 && matKind<2.5 && abs(P.y-.329)<.002 && N0.y>.65){
          col*=.66+.34*smoothstep(.05,.118,length(P.xz-vec2(2.90,-1.72)));
        }
        // Ambient creases at the five cushion bases, fading up the nap.
        if (matKind>2.5 && matKind<3.5 && P.y>.25 && P.y<.43 && N0.y>.3) {
          vec2 d=P.xz*vec2(1.,1.34);
          float base=min(length(d-vec2(2.55,-3.265*1.34)),length(d-vec2(3.89,-3.27*1.34)));
          base=min(base,length(d-vec2(4.06,-2.92*1.34)));
          base=min(base,length(d-vec2(2.806,-3.019*1.34)));
          base=min(base,length(d-vec2(2.436,-2.805*1.34)));
          roomAO*=1.-.48*(1.-smoothstep(.084,.321,base))*(1.-smoothstep(.32,.43,P.y));
        }
        // 5) Plush Velvet / Charlie Microfiber Sheen on Soft Furnishings (Whale Nest, Pillows, Cushions)
        if (matKind > 2.5 && matKind < 3.5) {
          float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          float upBias = 0.55 + 0.45 * max(N.y, 0.0);
          vec3 sheenCol = mix(uBakedTint * giLuma * 0.26, uSunColor * (0.20 * uSunIntensity * sunVis), 0.55);
          col += (alb+.095)*sheenCol*rim*(.74+.77*upBias)*(.73+.48*det.a);
        }

        // 6) Warm 2700K Overhead String-Bulb Glow Pools (Sunset & Night coziness)
        if (uBulbGlow > 0.005) {
          vec3 c1 = vec3(2.20, 2.58, -3.75) - P;
          vec3 c2 = vec3(4.55, 2.58, -3.45) - P;
          vec3 c3 = vec3(3.25, 2.56, -2.25) - P;
          float d1 = length(c1), d2 = length(c2), d3 = length(c3);
          float l1 = max((dot(N, c1 / max(d1, 0.01)) + 0.22) / 1.22, 0.0) / (1.0 + 0.52 * d1 * d1);
          float l2 = max((dot(N, c2 / max(d2, 0.01)) + 0.22) / 1.22, 0.0) / (1.0 + 0.52 * d2 * d2);
          float l3 = max((dot(N, c3 / max(d3, 0.01)) + 0.22) / 1.22, 0.0) / (1.0 + 0.52 * d3 * d3);
          // Narrow individual light pools below the string, preserving
          // moonlit floor at the window and dark gaps between the bulbs.
          vec3 spot=vec3(dot(c1.xz,c1.xz),dot(c2.xz,c2.xz),dot(c3.xz,c3.xz));
          float warmPool = dot(vec3(l1,l2,l3),.28+(5.4+5.3*night)/(1.+2.12*spot))*uBulbGlow;
          col += alb * microAO * vec3(1.24, 0.72, 0.30) * (warmPool * 0.42);
          if (isWoodSurf || (matKind > 3.5 && matKind < 4.5)) {
            vec3 Lavg = normalize(c2 / max(d2, 0.01) + c3 / max(d3, 0.01));
            col += vec3(1.28, 0.80, 0.38) * (ggxSpec(N, V, Lavg, max(rough, 0.26), F0) * uBulbGlow * 0.26);
          }
        }

        // 7) E09 Water-Wave Mood Lamp Animated 3D Optical Caustics (Night Mode!)
        if (uCaustics > 0.005 || uE09Glow > 0.005) {
          vec3 e09Pos = vec3(0.215, 0.65, -4.93);
          vec3 dE = P - e09Pos;
          float distE = length(dE);
          if (uCaustics > 0.005 && distE > 0.08 && distE < 8.8) {
            vec3 dirE = dE / distE;
            float facing = max((dot(N, -dirE) + 0.22) / 1.22, 0.0);
            float cone = smoothstep(-0.38, 0.10, dirE.y);
            float atten = 1.0 / (1.0 + 0.032 * distE * distE);
            vec2 projUv = dirE.xz / (abs(dirE.y) + 0.42);
            float caust = evalWaterCaustic(projUv, uTime);
            // Also project secondary gentle ripple pattern across ceiling/upper walls
            float upperBoost = 1.0 + 0.55 * smoothstep(0.9, 2.4, P.y);
            vec3 aquaBase = mix(vec3(0.08, 0.42, 0.92), vec3(0.42, 1.28, 1.65), clamp(caust * 1.20, 0.0, 1.0));
            col += alb * aquaBase * (uCaustics * facing * cone * atten * upperBoost * (0.14 + caust * 1.75));
          }
        }

        // 8) D02 Live Wall TV Dynamic Screen Bounce Light (when holding gamepad & playing TV mini-game!)
        if (uTvGlow > 0.005) {
          vec3 tvPos = vec3(6.42, 1.10, -2.70);
          vec3 toFrag = P - tvPos;
          float distT = length(toFrag);
          if (distT > 0.04 && distT < 5.2) {
            vec3 dirT = toFrag / distT;
            float inFront = smoothstep(-0.18, 0.30, -dirT.x);
            float faceT = max((dot(N, -dirT) + 0.22) / 1.22, 0.0);
            float attT = 1.0 / (1.0 + 0.38 * distT * distT);
            float pulse = 0.90 + 0.10 * sin(uTime * 4.5 + P.y * 2.0);
            vec3 tvCol = mix(vec3(0.36, 0.84, 1.42), vec3(0.68, 0.98, 1.32), 0.5 + 0.5 * sin(uTime * 2.1));
            float nightBoost = mix(1.0, 1.65, clamp(uCaustics, 0.0, 1.0));
            col += alb * tvCol * (uTvGlow * nightBoost * inFront * faceT * attT * pulse * 0.85);
            if (isWoodSurf) {
              col += tvCol * (ggxSpec(N, V, -dirT, max(rough, 0.26), F0) * uTvGlow * nightBoost * inFront * attT * 0.65);
            }
          }
        }

        return max(col * roomAO, vec3(0.0));
      }
    `;

    // =========================================================================
    // 4. Volumetric Window Sunbeams + Deterministic Floating Dust Motes
    // =========================================================================
    function createSunbeamsGroup(sharedUniforms) {
      const group = new THREE.Group();
      group.name = 'RoomFX_Volumetric_Sunbeams';

      const beamUniforms = {
        uTime: sharedUniforms.uTime,
        uBeamColor: { value: new THREE.Vector3(1.18, 1.08, 0.92) },
        uBeamIntensity: { value: 0.075 },
      };

      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: beamUniforms,
        vertexShader: /* glsl */`
          out vec2 vUv;
          out vec3 vWorldPos;
          out vec3 vWorldNrm;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNrm = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: /* glsl */`
          precision highp float;
          in vec2 vUv;
          in vec3 vWorldPos;
          in vec3 vWorldNrm;
          out vec4 outColor;
          uniform float uTime, uBeamIntensity;
          uniform vec3 uBeamColor;

          float h21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float vn(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {
            if (uBeamIntensity < 0.001) discard;
            float sideFade = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 1.85);
            float lenFade = smoothstep(0.0, 0.16, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 1.45);
            float floorClip = smoothstep(0.02, 0.34, vWorldPos.y);
            float roomClip = smoothstep(0.05, 0.45, vWorldPos.x) * smoothstep(6.55, 6.15, vWorldPos.x) * smoothstep(-0.08, -0.55, vWorldPos.z);

            vec3 V = normalize(cameraPosition - vWorldPos);
            float viewSoft = pow(abs(dot(normalize(vWorldNrm), V)), 0.72);
            float distFade = smoothstep(0.45, 1.45, distance(cameraPosition, vWorldPos));

            float wisp = 0.72 + 0.28 * vn(vec2(vUv.x * 3.8 + uTime * 0.04, vUv.y * 2.4 - uTime * 0.06));
            float a = sideFade * lenFade * floorClip * roomClip * viewSoft * distFade * wisp * uBeamIntensity;
            if (a < 0.0005) discard;
            outColor = vec4(uBeamColor * a, 1.0);
          }`,
      });

      // 4 sunlit window bay centers matching mullions at x = 1.65, 3.30, 4.95
      const bays = [
        { x: 1.24, width: 0.72, topY: 2.52, botY: 0.95, len: 4.1 },
        { x: 2.47, width: 1.34, topY: 2.66, botY: 0.65, len: 4.8 },
        { x: 4.12, width: 1.34, topY: 2.66, botY: 0.65, len: 4.8 },
        { x: 5.36, width: 0.72, topY: 2.52, botY: 0.95, len: 4.1 },
      ];

      const shaftMeshes = [];
      for (const b of bays) {
        // Two gently crossed soft ribbons per bay so volumetric shafts stay soft from all azimuth angles
        for (const tilt of [-0.22, 0.22]) {
          const g = new THREE.BufferGeometry();
          const pos = new Float32Array(4 * 3);
          const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
          g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
          g.setIndex([0, 1, 2, 0, 2, 3]);
          const m = new THREE.Mesh(g, mat);
          m.frustumCulled = false;
          m.renderOrder = 6;
          m.userData.bay = b;
          m.userData.tilt = tilt;
          group.add(m);
          shaftMeshes.push(m);
        }
      }

      const _dir = new THREE.Vector3();
      function updateOrientation(sunDirVec) {
        // Light travels inward along -sunDirVec
        _dir.copy(sunDirVec).normalize().negate();
        for (const m of shaftMeshes) {
          const b = m.userData.bay;
          const tilt = m.userData.tilt;
          const hw = b.width * 0.5;
          const z0 = -5.28;
          const y0 = b.topY;
          const dxSpread = Math.cos(tilt) * hw;
          const dySpread = Math.sin(tilt) * hw * 0.45;
          const p0 = [b.x - dxSpread, y0 - dySpread, z0];
          const p1 = [b.x + dxSpread, y0 + dySpread, z0];
          const endGrow = 1.24;
          const p2 = [
            b.x + dxSpread * endGrow + _dir.x * b.len,
            y0 + dySpread * endGrow + _dir.y * b.len,
            z0 + _dir.z * b.len,
          ];
          const p3 = [
            b.x - dxSpread * endGrow + _dir.x * b.len,
            y0 - dySpread * endGrow + _dir.y * b.len,
            z0 + _dir.z * b.len,
          ];
          const attr = m.geometry.attributes.position;
          attr.setXYZ(0, p0[0], p0[1], p0[2]);
          attr.setXYZ(1, p1[0], p1[1], p1[2]);
          attr.setXYZ(2, p2[0], p2[1], p2[2]);
          attr.setXYZ(3, p3[0], p3[1], p3[2]);
          attr.needsUpdate = true;
          m.geometry.computeVertexNormals();
        }
      }

      return { group, uniforms: beamUniforms, updateOrientation };
    }

    function createDustMotes(sharedUniforms, count = 160) {
      const basePos = new Float32Array(count * 3);
      const seeds = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const r1 = hash2i(i, 1, 701);
        const r2 = hash2i(i, 2, 709);
        const r3 = hash2i(i, 3, 719);
        const r4 = hash2i(i, 4, 727);
        basePos[i * 3]     = 0.45 + r1 * 5.70;
        basePos[i * 3 + 1] = 0.22 + r2 * 2.25;
        basePos[i * 3 + 2] = -5.12 + r3 * 4.25;
        seeds[i * 4]     = r4 * 6.2831853;
        seeds[i * 4 + 1] = 0.45 + hash2i(i, 5, 733) * 0.85;
        seeds[i * 4 + 2] = 0.65 + hash2i(i, 6, 739) * 0.95;
        seeds[i * 4 + 3] = hash2i(i, 7, 743);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

      const dustUniforms = {
        uTime: sharedUniforms.uTime,
        uSunDir: sharedUniforms.uSunDir,
        uSunIntensity: sharedUniforms.uSunIntensity,
        uCaustics: sharedUniforms.uCaustics,
        uDustIntensity: { value: 0.65 },
        uDustColor: { value: new THREE.Vector3(1.25, 1.18, 1.02) },
        uPixelRatio: { value: 1.0 },
      };

      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: dustUniforms,
        vertexShader: /* glsl */`
          in vec4 aSeed;
          out float vAlpha;
          out float vWarmth;
          uniform float uTime, uSunIntensity, uCaustics, uDustIntensity, uPixelRatio;
          uniform vec3 uSunDir;

          void main() {
            float t = uTime * (0.22 + 0.16 * aSeed.y) + aSeed.x;
            vec3 p = position;
            p.x += sin(t * 0.78 + aSeed.w * 6.28) * 0.18;
            p.y += sin(t * 0.52 + aSeed.x) * 0.12;
            p.z += cos(t * 0.64 + aSeed.w * 4.1) * 0.16;

            // Check if dust mote lies inside the sunlit window volume
            float inBeam = 0.25;
            if (uSunDir.z < -0.05) {
              float tW = (-5.42 - p.z) / uSunDir.z;
              if (tW > 0.0) {
                vec2 w = p.xy + uSunDir.xy * tW;
                float ox = smoothstep(0.10, 0.40, w.x) * (1.0 - smoothstep(6.20, 6.50, w.x));
                float oy = smoothstep(0.10, 0.35, w.y) * (1.0 - smoothstep(2.45, 2.72, w.y));
                inBeam = mix(0.15, 1.0, ox * oy);
              }
            }
            float nightGlow = uCaustics * (0.45 + 0.55 * smoothstep(4.5, 0.8, distance(p, vec3(0.22, 0.8, -4.9))));
            float energy = max(inBeam * (0.30 + uSunIntensity * 0.95), nightGlow);

            float twinkle = 0.52 + 0.48 * sin(uTime * (1.4 + aSeed.y * 1.6) + aSeed.x * 3.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float dist = max(-mv.z, 0.1);
            float nearFade = smoothstep(0.32, 0.95, dist) * (1.0 - smoothstep(5.5, 8.2, dist));

            vAlpha = energy * twinkle * nearFade * uDustIntensity;
            vWarmth = aSeed.w;
            gl_PointSize = clamp((13.0 * aSeed.z * uPixelRatio) / dist, 2.0, 16.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */`
          precision highp float;
          in float vAlpha;
          in float vWarmth;
          out vec4 outColor;
          uniform vec3 uDustColor;
          void main() {
            if (vAlpha < 0.004) discard;
            vec2 q = gl_PointCoord - 0.5;
            float r = length(q) * 2.0;
            if (r > 1.0) discard;
            float bokeh = exp(-r * r * 5.2) * 0.78 + pow(1.0 - r, 2.2) * 0.22;
            vec3 c = uDustColor * mix(vec3(0.92, 0.98, 1.06), vec3(1.10, 1.00, 0.88), vWarmth);
            outColor = vec4(c * bokeh * vAlpha * 0.52, 1.0);
          }`,
      });

      const points = new THREE.Points(geo, mat);
      points.name = 'RoomFX_Dust_Motes';
      points.frustumCulled = false;
      points.renderOrder = 7;
      return { points, uniforms: dustUniforms };
    }

    // =========================================================================
    // 5. Pre-AgX Multi-Scale HDR Soft Halation Bloom & Optical Vignette
    // =========================================================================
    function createHdrPostProcessor() {
      const postScene = new THREE.Scene();
      const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const quadGeo = new THREE.PlaneGeometry(2, 2);

      const postVS = /* glsl */`
        out vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

      // Pass 1: Karis-averaged 4-box soft-knee HDR bright pass (half-res)
      const brightMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false, depthWrite: false, blending: THREE.NoBlending,
        uniforms: {
          tSrc: { value: null },
          uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
          uThreshold: { value: 1.15 },
          uKnee: { value: 0.45 },
        },
        vertexShader: postVS,
        fragmentShader: /* glsl */`
          precision highp float;
          in vec2 vUv;
          out vec4 outColor;
          uniform sampler2D tSrc;
          uniform vec2 uTexel;
          uniform float uThreshold, uKnee;

          vec3 prefilter(vec3 c) {
            c = clamp(c, vec3(0.0), vec3(18.0));
            float br = max(c.r, max(c.g, c.b));
            float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
            soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
            float contrib = max(br - uThreshold, soft) / max(br, 1e-4);
            return c * contrib;
          }
          float karisW(vec3 c) {
            return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)));
          }
          void main() {
            vec2 o = uTexel * 0.75;
            vec3 c0 = prefilter(texture(tSrc, vUv + vec2(-o.x, -o.y)).rgb);
            vec3 c1 = prefilter(texture(tSrc, vUv + vec2( o.x, -o.y)).rgb);
            vec3 c2 = prefilter(texture(tSrc, vUv + vec2(-o.x,  o.y)).rgb);
            vec3 c3 = prefilter(texture(tSrc, vUv + vec2( o.x,  o.y)).rgb);
            float w0 = karisW(c0), w1 = karisW(c1), w2 = karisW(c2), w3 = karisW(c3);
            vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 1e-4);
            outColor = vec4(avg, 1.0);
          }`,
      });

      // Pass 2/3: 9-tap separable Gaussian blur (wide dreamy halation)
      const blurMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false, depthWrite: false, blending: THREE.NoBlending,
        uniforms: {
          tSrc: { value: null },
          uDir: { value: new THREE.Vector2(1 / 320, 0) },
        },
        vertexShader: postVS,
        fragmentShader: /* glsl */`
          precision highp float;
          in vec2 vUv;
          out vec4 outColor;
          uniform sampler2D tSrc;
          uniform vec2 uDir;
          void main() {
            vec3 s = texture(tSrc, vUv).rgb * 0.227027;
            s += (texture(tSrc, vUv + uDir * 1.384615).rgb + texture(tSrc, vUv - uDir * 1.384615).rgb) * 0.316216;
            s += (texture(tSrc, vUv + uDir * 3.230769).rgb + texture(tSrc, vUv - uDir * 3.230769).rgb) * 0.070270;
            outColor = vec4(s, 1.0);
          }`,
      });

      // Pass 4: Linear HDR Composite (HDR + tight bloom + wide warm halation + subtle optical vignette)
      const compMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false, depthWrite: false, blending: THREE.NoBlending,
        uniforms: {
          tHDR: { value: null },
          tBloomTight: { value: null },
          tBloomWide: { value: null },
          uBloomStrength: { value: 0.17 },
          uHalationTint: { value: new THREE.Vector3(1.06, 0.99, 0.92) },
          uVignette: { value: 0.14 },
        },
        vertexShader: postVS,
        fragmentShader: /* glsl */`
          precision highp float;
          in vec2 vUv;
          out vec4 outColor;
          uniform sampler2D tHDR, tBloomTight, tBloomWide;
          uniform float uBloomStrength, uVignette;
          uniform vec3 uHalationTint;
          void main() {
            vec3 hdr = max(texture(tHDR, vUv).rgb, vec3(0.0));
            vec3 tight = texture(tBloomTight, vUv).rgb;
            vec3 wide = texture(tBloomWide, vUv).rgb;
            vec3 bloom = tight * 0.32 + wide * 0.68 * uHalationTint;
            vec3 col = hdr + bloom * uBloomStrength;
            vec2 dv = vUv - 0.5;
            float vig = 1.0 - clamp(dot(dv, dv) * 2.15 * uVignette, 0.0, 0.42);
            col *= vig;
            outColor = vec4(max(col, vec3(0.0)), 1.0);
          }`,
      });

      const quad = new THREE.Mesh(quadGeo, brightMat);
      quad.frustumCulled = false;
      postScene.add(quad);

      let bloomHalf = null;
      let bloomQuarterA = null;
      let bloomQuarterB = null;
      let hdrComp = null;
      let curW = 0, curH = 0;

      function makeRT(w, h) {
        return new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: false,
          stencilBuffer: false,
          samples: 0,
        });
      }

      function setSize(w, h) {
        const iw = Math.max(4, Math.floor(w));
        const ih = Math.max(4, Math.floor(h));
        if (iw === curW && ih === curH && hdrComp) return;
        curW = iw; curH = ih;
        if (bloomHalf) bloomHalf.dispose();
        if (bloomQuarterA) bloomQuarterA.dispose();
        if (bloomQuarterB) bloomQuarterB.dispose();
        if (hdrComp) hdrComp.dispose();
        bloomHalf = makeRT(Math.floor(iw / 2), Math.floor(ih / 2));
        bloomQuarterA = makeRT(Math.floor(iw / 4), Math.floor(ih / 4));
        bloomQuarterB = makeRT(Math.floor(iw / 4), Math.floor(ih / 4));
        hdrComp = makeRT(iw, ih);
        brightMat.uniforms.uTexel.value.set(1 / iw, 1 / ih);
      }

      function render(renderer, hdrTexture, bloomEnabled) {
        if (!hdrComp) return hdrTexture;
        const prevStrength = compMat.uniforms.uBloomStrength.value;
        if (!bloomEnabled || prevStrength < 0.001) {
          // Still apply gentle optical vignette cleanly if > 0
          if (compMat.uniforms.uVignette.value < 0.001) return hdrTexture;
          compMat.uniforms.uBloomStrength.value = 0.0;
          compMat.uniforms.tHDR.value = hdrTexture;
          compMat.uniforms.tBloomTight.value = bloomHalf.texture;
          compMat.uniforms.tBloomWide.value = bloomQuarterA.texture;
          quad.material = compMat;
          renderer.setRenderTarget(hdrComp);
          renderer.render(postScene, postCam);
          compMat.uniforms.uBloomStrength.value = prevStrength;
          return hdrComp.texture;
        }

        // 1) Half-res Karis bright extract
        brightMat.uniforms.tSrc.value = hdrTexture;
        quad.material = brightMat;
        renderer.setRenderTarget(bloomHalf);
        renderer.render(postScene, postCam);

        // 2) Downsample & horizontal blur -> bloomQuarterA
        blurMat.uniforms.tSrc.value = bloomHalf.texture;
        blurMat.uniforms.uDir.value.set(1.25 / bloomQuarterA.width, 0.0);
        quad.material = blurMat;
        renderer.setRenderTarget(bloomQuarterA);
        renderer.render(postScene, postCam);

        // 3) Vertical blur -> bloomQuarterB
        blurMat.uniforms.tSrc.value = bloomQuarterA.texture;
        blurMat.uniforms.uDir.value.set(0.0, 1.25 / bloomQuarterB.height);
        renderer.setRenderTarget(bloomQuarterB);
        renderer.render(postScene, postCam);

        // 4) Second wider H + V pass for smooth cinematic halation
        blurMat.uniforms.tSrc.value = bloomQuarterB.texture;
        blurMat.uniforms.uDir.value.set(2.1 / bloomQuarterA.width, 0.0);
        renderer.setRenderTarget(bloomQuarterA);
        renderer.render(postScene, postCam);

        blurMat.uniforms.tSrc.value = bloomQuarterA.texture;
        blurMat.uniforms.uDir.value.set(0.0, 2.1 / bloomQuarterB.height);
        renderer.setRenderTarget(bloomQuarterB);
        renderer.render(postScene, postCam);

        // 5) Final linear HDR composite -> hdrComp
        compMat.uniforms.tHDR.value = hdrTexture;
        compMat.uniforms.tBloomTight.value = bloomHalf.texture;
        compMat.uniforms.tBloomWide.value = bloomQuarterB.texture;
        quad.material = compMat;
        renderer.setRenderTarget(hdrComp);
        renderer.render(postScene, postCam);

        return hdrComp.texture;
      }

      return { setSize, render, brightMat, compMat };
    }

    // =========================================================================
    // 6. Main Controller Factory: createRoomFX
    // =========================================================================
    function createRoomFX({ renderer, scene, lightGainUniform, dbgUniform, qualityLevel = 'high', onMoodChange }) {
      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const tex = generateProceduralTextures(maxAniso);

      const useShadows = qualityLevel !== 'low';
      const shadowMapSize = qualityLevel === 'high' ? 2048 : 1024;
      const useBloom = qualityLevel !== 'low' && qualityLevel !== 'mobile';

      renderer.shadowMap.enabled = useShadows;
      // Three.js r187 removed PCFSoftShadowMap; BasicShadowMap gives DepthTexture with compareFunction=null
      // so our custom GLSL3 9-tap rotated Vogel-disk soft filter samples sampler2D cleanly with zero validation error!
      renderer.shadowMap.type = THREE.BasicShadowMap;
      renderer.shadowMap.autoUpdate = true;

      const sharedUniforms = {
        uTexWood: { value: tex.texWood },
        uVisitorPos: { value: new THREE.Vector3(0,5,0) },
        uOwnerPos: { value: new THREE.Vector3(0,5,0) },
        uTexFabric: { value: tex.texFabric },
        uTexPlaster: { value: tex.texPlaster },
        uTexCeramic: { value: tex.texCeramic },
        uSunShadowMap: { value: tex.whiteTex },
        uSunShadowMatrix: { value: new THREE.Matrix4() },
        uSunDir: { value: new THREE.Vector3(0.26, 0.56, -0.785).normalize() },
        uSunColor: { value: new THREE.Vector3(1.55, 1.36, 1.12) },
        uSunIntensity: { value: 0.62 },
        uBakedScale: { value: 0.78 },
        uBakedTint: { value: new THREE.Vector3(0.95, 0.99, 1.06) },
        uGiContrast: { value: 0.14 },
        uSpecGain: { value: 1.05 },
        uWindowSpecColor: { value: new THREE.Vector3(0.85, 1.05, 1.28) },
        uWindowSpecGain: { value: 0.36 },
        uHasShadow: { value: 0.0 },
        uShadowMapSize: { value: shadowMapSize },
        uShadowRadius: { value: qualityLevel === 'high' ? 2.6 : 2.1 },
        uBulbGlow: { value: 0.08 },
        uCaustics: { value: 0.0 },
        uE09Glow: { value: 0.08 },
        uTvGlow: { value: 0.0 },
        uTime: { value: 0.0 },
      };

      const MAT_KIND_BY_GROUP = {
        shell: 0,
        floor: 1,
        furniture: 2,
        soft: 3,
        props: 4,
        decal: 5,
        curtain: 6,
      };

      const roomVS = /* glsl */`
        centroid out vec2 vUv;
        out vec3 vWorldPos;
        out vec3 vWorldNrm;
        uniform float matKind, uTime;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          if (matKind > 5.5) {
            // Pin the rail and the tiebacks. The free hem catches the breeze.
            float w = smoothstep(.02,.84,abs(wp.y-1.10))*(1.-smoothstep(1.7,2.74,wp.y));
            float gust = sin(uTime*1.37 + wp.x*3.1 + wp.y*1.4);
            wp.z += w*(.021*gust+.009*sin(wp.x*52.+uTime*1.52));
            wp.x += w*.012*gust;
          }
          vWorldPos = wp.xyz;
          vWorldNrm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`;

      const roomFS = /* glsl */`
        precision highp float;
        centroid in vec2 vUv;
        in vec3 vWorldPos;
        in vec3 vWorldNrm;
        out vec4 outColor;
        uniform sampler2D albedoMap, lightMap, emitMap;
        uniform float rgbmM, emitM, hasEmit, gain, opacity, matKind, uLightSqrt;
        uniform vec3 albedoConst, addLight, tint;
        uniform float useConst, dbgMode, albedoAlpha;
        ${ROOM_FX_GLSL}
        void main() {
          vec4 at = texture(albedoMap, vUv);
          vec3 alb = (useConst > 0.5 ? albedoConst : at.rgb) * tint;
          // Run stripes continuously over the curl of the throw.
          if (matKind > 3.1 && matKind < 3.4) {
            float across = (vUv.x-.5)*.462;
            float along = vUv.y*.75;
            float wave = along + sin(across*19.)*.014;
            float band = abs(fract(wave*8.)-.5);
            float border = smoothstep(.191,.202,abs(across));
            float stitch=1.-smoothstep(.013,.025,abs(band-.154));
            float dye=max(border,1.-smoothstep(.049,.076,band));
            alb=mix(vec3(.69,.86,.96),vec3(.079,.292,.54),dye);
            alb=mix(alb,vec3(.64,.42,.186),stitch*.64);
            alb*=.91+.09*cos(across*128.+sin(along*8.));
            alb *= .65+.30*smoothstep(.1,.35,vWorldPos.y);
          }
          float a = albedoAlpha > 0.5 ? at.a : 1.0;
          if (matKind > 5.5) {
            float fold = smoothstep(.25,.89,abs(normalize(vWorldNrm).x));
            float trim=1.-smoothstep(.009,.014,abs(vWorldPos.y-2.55));
            alb*=mix(vec3(.95,.99,1.),vec3(.35,.565,.716),fold);
            alb=mix(alb,vec3(.29,.58,.76),.70*trim);
            a = min(1.,a*(1.15+fold*.56));
          }
          if (a < 0.004) discard;
          vec4 l = texture(lightMap, vUv);
          vec3 rawGI = (uLightSqrt > 0.5 ? (l.rgb * l.rgb) : (l.rgb * l.a)) * rgbmM * gain;
          if (matKind > 3.1 && matKind < 3.4) rawGI = vec3(.89);
          else if (matKind>2.5 && matKind<3.5) rawGI=max(rawGI,vec3(.19,.215,.26));
          vec3 col = shadeRoomSurface(alb, rawGI, addLight, vWorldPos, vWorldNrm, vUv, matKind);
          if (hasEmit > 0.5) {
            vec4 e = texture(emitMap, vUv);
            col += (uLightSqrt > 0.5 ? (e.rgb * e.rgb) : (e.rgb * e.a)) * emitM;
          }
          // Frosted diffuser, with the light concentrated inside the glass.
          // Keep the glow in range even with the baked emission texture.
          if (matKind>3.5 && matKind<4.5 && vWorldPos.y>.566 && vWorldPos.y<.672 &&
              distance(vWorldPos.xz,vec2(.215,-4.93))<.0395) {
            float core=1.-smoothstep(.0,.058,abs(vWorldPos.y-.618));
            float rib=.5+.5*sin(375.*vWorldPos.y);
            float power=min(1.,uE09Glow*.31)*(.94+.06*sin(uTime*2.2));
            vec3 frost=mix(vec3(.82,.83,.75),vec3(.20,.55,.86),power);
            col=frost*(.78+.22*core+.035*rib)+vec3(.46,.35,.25)*core*power;
          }
          if (dbgMode > 0.5) {
            col = dbgMode < 1.5 ? alb : (dbgMode < 2.5 ? rawGI : (dbgMode < 3.5 ? vec3(fract(vUv * 64.0), 0.25) : vec3(vUv, 7.0)));
          }
          outColor = vec4(col, opacity * a);
        }`;

      function createRoomMaterial(maps, extra = {}) {
        const kind = typeof extra.matKind === 'number'
          ? extra.matKind
          : (MAT_KIND_BY_GROUP[extra.group] ?? 0);
        return new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3,
          side: THREE.DoubleSide,
          forceSinglePass: kind === 6,
          transparent: !!extra.transparent,
          depthWrite: !extra.transparent,
          uniforms: Object.assign({
            albedoMap: { value: maps.albedo },
            lightMap: { value: maps.light },
            emitMap: { value: maps.emit || maps.light },
            rgbmM: { value: maps.M },
            emitM: { value: maps.emitM || 16 },
            hasEmit: { value: maps.emit ? 1 : 0 },
            uLightSqrt: { value: maps.lightSqrt ? 1.0 : 0.0 },
            gain: { value: extra.gain ?? lightGainUniform.value },
            opacity: { value: extra.opacity ?? 1.0 },
            matKind: { value: kind },
            tint: { value: new THREE.Vector3(...(extra.tint || [1, 1, 1])) },
            albedoConst: { value: new THREE.Vector3(...(extra.albedoConst || [1, 1, 1])) },
            useConst: { value: extra.albedoConst ? 1 : 0 },
            addLight: { value: new THREE.Vector3(...(extra.addLight || [0, 0, 0])) },
            dbgMode: dbgUniform,
            albedoAlpha: { value: extra.albedoAlpha ? 1 : 0 },
          }, sharedUniforms),
          vertexShader: roomVS,
          fragmentShader: roomFS,
        });
      }

      // Seamless South Wall & Baseboard infill sharing 100% identical PBR/Gobo/Shadow/Caustics shading
      function createSouthWallInfill(shellMaps) {
        const group = new THREE.Group();
        group.name = 'Seamless_South_Wall_Infill';

        const wallMat = new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3,
          side: THREE.DoubleSide,
          uniforms: Object.assign({
            albedoMap: { value: shellMaps.albedo },
            lightMap: { value: shellMaps.light },
            rgbmM: { value: shellMaps.M },
            uLightSqrt: { value: shellMaps.lightSqrt ? 1.0 : 0.0 },
            gain: lightGainUniform,
            dbgMode: dbgUniform,
          }, sharedUniforms),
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
            uniform float rgbmM, gain, dbgMode, uLightSqrt;
            ${ROOM_FX_GLSL}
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
              vec3 rawGI = mix(lightL, lightR, s);

              float topMix = smoothstep(2.22, 2.52, vPos.y) * smoothstep(0.0, 0.14, tx) * smoothstep(1.0, 0.86, tx);
              if (topMix > 0.001) {
                float tyTop = clamp((vPos.y - 2.23) / 0.77, 0.0, 1.0);
                vec2 uvTop = vec2(mix(0.925, 0.858, tx), mix(0.550, 0.506, tyTop));
                rawGI = mix(rawGI, decLight(uvTop), topMix);
              }

              vec2 uvAlb = vec2(clamp(mix(0.842, 0.658, vy), 0.658, 0.842), 0.740 + tx * 0.068);
              vec3 alb = texture(albedoMap, uvAlb).rgb;
              vec3 albL = texture(albedoMap, uvL1).rgb;
              vec3 albR = texture(albedoMap, uvR1).rgb;
              alb = mix(alb, albL, 1.0 - smoothstep(0.0, 0.10, tx));
              alb = mix(alb, albR, smoothstep(0.90, 1.0, tx));

              vec3 col = shadeRoomSurface(alb, rawGI, vec3(0.0), vPos, vNrm, uvAlb, 0.0);
              if (dbgMode > 0.5) col = dbgMode < 1.5 ? alb : rawGI;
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
          uniforms: Object.assign({
            albedoMap: { value: shellMaps.albedo },
            lightMap: { value: shellMaps.light },
            rgbmM: { value: shellMaps.M },
            uLightSqrt: { value: shellMaps.lightSqrt ? 1.0 : 0.0 },
            gain: lightGainUniform,
          }, sharedUniforms),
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
            ${ROOM_FX_GLSL}
            vec3 decLight(vec2 uv) {
              vec4 l = texture(lightMap, uv);
              return (uLightSqrt > 0.5 ? (l.rgb * l.rgb) : (l.rgb * l.a)) * rgbmM * gain;
            }
            void main() {
              float tx = clamp((vPos.x - 0.586) / 1.228, 0.0, 1.0);
              float vy = (0.25 + 0.2) / 3.2;
              vec2 uvL = vec2(0.296, mix(0.77711, 0.97643, vy));
              vec2 uvR = vec2(mix(0.84936, 0.65004, vy), 0.695);
              vec3 rawGI = mix(decLight(uvL), decLight(uvR), smoothstep(0.0, 1.0, tx));
              vec3 alb = texture(albedoMap, vec2(0.7613, 0.0544)).rgb;
              float shade = vNrm.y > 0.5 ? 1.06 : 0.92;
              vec3 col = shadeRoomSurface(alb * shade, rawGI, vec3(0.0), vPos, vNrm, vec2(0.7613, 0.0544), 0.0);
              outColor = vec4(col, 1.0);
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

      // Volumetrics & HDR Post-Processing
      const sunbeams = createSunbeamsGroup(sharedUniforms);
      const dust = createDustMotes(sharedUniforms, qualityLevel === 'low' ? 70 : 160);
      scene.add(sunbeams.group, dust.points);
      const post = createHdrPostProcessor();

      // Attached live scene handles
      let refAvatar = null;
      let refAdultAvatar = null;
      let refExterior = null;
      let refColour = null;
      let refHalos = null;
      let furBaseEntries = [];
      let haloBase = { core: 6.0, tail: 0.9 };
      let colourBase = null;
      let moodIdx = 0;
      let lastShadowSyncRender = -1;

      function syncShadowUniformsFromSun() {
        if (!useShadows || !refAvatar || !refAvatar.lights || !refAvatar.lights.sun) return;
        const sun = refAvatar.lights.sun;
        if (sun.shadow && sun.shadow.map && sun.shadow.map.depthTexture) {
          sharedUniforms.uSunShadowMap.value = sun.shadow.map.depthTexture;
          sharedUniforms.uSunShadowMatrix.value.copy(sun.shadow.matrix);
          sharedUniforms.uHasShadow.value = 1.0;
        }
      }

      function registerCharacterShadow(rootObj) {
        if (!rootObj) return;
        rootObj.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = useShadows;
          // Keep receiveShadow=false on anime crayon/porcelain characters so their 2D faceplates never get nose shadow acne!
          o.receiveShadow = false;
        });
      }

      function attachSceneObjects({ meshes, furGroup, halos, exterior, avatar, colour }) {
        refAvatar = avatar;
        refExterior = exterior;
        refColour = colour;
        refHalos = halos;

        if (colour && colour.material && colour.material.uniforms) {
          const cu = colour.material.uniforms;
          colourBase = {
            exposureBoost: cu.exposureBoost.value,
            hsvSat: cu.hsvSat.value,
            liftLGG: cu.liftLGG.value.clone(),
            gain: cu.gain.value.clone(),
          };
        }

        if (halos && halos.material && halos.material.uniforms) {
          haloBase = {
            core: halos.material.uniforms.core.value,
            tail: halos.material.uniforms.tail.value,
          };
        }

        furBaseEntries = [];
        if (furGroup) {
          for (const sh of furGroup.children) {
            if (sh.material && sh.material.uniforms && sh.material.uniforms.gain && sh.material.uniforms.tint) {
              furBaseEntries.push({
                mat: sh.material,
                baseGain: sh.material.uniforms.gain.value,
                baseTint: sh.material.uniforms.tint.value.clone(),
              });
            }
          }
        }

        // Configure sun DirectionalLight shadow frustum tightly around the 6.6 x 5.4 m cottage
        if (avatar && avatar.lights && avatar.lights.sun) {
          const sun = avatar.lights.sun;
          sun.target.position.set(3.3, 0.45, -2.7);
          if (!sun.target.parent) scene.add(sun.target);
          sun.castShadow = useShadows;
          sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
          const sc = sun.shadow.camera;
          sc.left = -4.2;
          sc.right = 4.2;
          sc.top = 3.6;
          sc.bottom = -3.2;
          sc.near = 0.5;
          sc.far = 15.0;
          sc.updateProjectionMatrix();
        }

        // Register Smol Chibi Dafeiyu v9 meshes as real-time skinned shadow casters
        if (avatar && avatar.model) {
          registerCharacterShadow(avatar.model);
        }

        // Register interior 3D furniture & props as shadow casters (exclude outer walls/ceiling/floor/flat rug/decals)
        for (const m of meshes) {
          const g = m.userData && m.userData.t665u_group;
          const n = m.name || '';
          const isFlatRug = n.startsWith('B03-');
          const isCurtain = n.startsWith('A02-04');
          const shouldCast = useShadows && !isFlatRug && !isCurtain && (g === 'furniture' || g === 'props' || g === 'soft');
          m.castShadow = shouldCast;
          m.receiveShadow = false;

          // Sync shadow depthTexture right after shadowMap.render() inside WebGLRenderer.render() — works even on Frame 0!
          if (g && g !== 'bulbs') {
            const prevOnBefore = m.onBeforeRender;
            m.onBeforeRender = function (r, s, cam, geo, mat, grp) {
              if (mat && mat.uniforms && mat.uniforms.uSunShadowMap && r.info.render.frame !== lastShadowSyncRender) {
                lastShadowSyncRender = r.info.render.frame;
                syncShadowUniformsFromSun();
              }
              if (prevOnBefore) prevOnBefore.call(this, r, s, cam, geo, mat, grp);
            };
          }
        }
      }

      function registerAdultAvatar(adultAv) {
        refAdultAvatar = adultAv;
        if (adultAv && adultAv.root) {
          registerCharacterShadow(adultAv.root);
        }
        // Sync contact shadow opacity with current mood
        const m = MOOD_PRESETS[moodIdx];
        if (adultAv && adultAv.shadow && adultAv.shadow.material) {
          adultAv.shadow.userData.light = .84 + m.charLights.contactShadowOp * .42;
        }
      }

      // Advance only while changing the light. Capture the current mix so rapid taps
      // can reverse a transition without snapping the direct light or the horizon.
      let activeLight=null, transition=null;
      const mixColour=new THREE.Color();
      function blendLight(from,to,k,key) {
        if(typeof to==='number'){
          if(['hemiSky','hemiGround','sunColor','fillColor'].includes(key))
            return mixColour.setHex(from).lerp(new THREE.Color(to),k).getHex();
          return from+(to-from)*k;
        }
        if(Array.isArray(to))return to.map((v,i)=>from[i]+(v-from[i])*k);
        if(typeof to!=='object')return to;
        const state={};
        for(const prop in to)state[prop]=blendLight(from[prop],to[prop],k,prop);
        return state;
      }
      function applyMood(idxOrKey) {
        let idx = moodIdx;
        if (typeof idxOrKey === 'number' && Number.isFinite(idxOrKey)) {
          idx = ((Math.round(idxOrKey) % MOOD_PRESETS.length) + MOOD_PRESETS.length) % MOOD_PRESETS.length;
        } else if (typeof idxOrKey === 'string') {
          const found = MOOD_PRESETS.findIndex((p) => p.key === idxOrKey.toLowerCase());
          if (found >= 0) idx = found;
        }
        moodIdx = idx;
        const m = MOOD_PRESETS[moodIdx];
        const target={...m,hours:MOOD_PRESETS.map((_,i)=>Number(i===idx))};
        if(!activeLight) setLight(target);
        else transition={from:activeLight,to:target,since:sharedUniforms.uTime.value};
        onMoodChange?.(m);
        return m;
      }

      function setLight(m){
        activeLight=m;
        sharedUniforms.uSunDir.value.set(m.sunDir[0], m.sunDir[1], m.sunDir[2]).normalize();
        sharedUniforms.uSunColor.value.set(m.sunColor[0], m.sunColor[1], m.sunColor[2]);
        sharedUniforms.uSunIntensity.value = m.sunIntensity;
        sharedUniforms.uBakedScale.value = m.bakedScale;
        sharedUniforms.uBakedTint.value.set(m.bakedTint[0], m.bakedTint[1], m.bakedTint[2]);
        sharedUniforms.uGiContrast.value = m.giContrast;
        sharedUniforms.uSpecGain.value = m.specGain;
        sharedUniforms.uWindowSpecColor.value.set(m.windowSpecColor[0], m.windowSpecColor[1], m.windowSpecColor[2]);
        sharedUniforms.uWindowSpecGain.value = m.windowSpecGain;
        sharedUniforms.uBulbGlow.value = m.bulbGlow;
        sharedUniforms.uCaustics.value = m.caustics;
        sharedUniforms.uE09Glow.value = m.e09Glow;

        sunbeams.uniforms.uBeamIntensity.value = m.beamIntensity;
        sunbeams.uniforms.uBeamColor.value.set(m.beamColor[0], m.beamColor[1], m.beamColor[2]);
        sunbeams.updateOrientation(sharedUniforms.uSunDir.value);

        dust.uniforms.uDustIntensity.value = m.dustIntensity;
        dust.uniforms.uDustColor.value.set(m.dustColor[0], m.dustColor[1], m.dustColor[2]);

        post.brightMat.uniforms.uThreshold.value = m.bloomThreshold;
        post.compMat.uniforms.uBloomStrength.value = m.bloomStrength;
        post.compMat.uniforms.uHalationTint.value.set(m.halationTint[0], m.halationTint[1], m.halationTint[2]);
        post.compMat.uniforms.uVignette.value = m.vignette;

        // Sync shell fur group with room GI + mood tint
        for (const f of furBaseEntries) {
          f.mat.uniforms.gain.value = f.baseGain * m.furGainMul;
          f.mat.uniforms.tint.value.set(
            f.baseTint.x * m.furTintMul[0],
            f.baseTint.y * m.furTintMul[1],
            f.baseTint.z * m.furTintMul[2]
          );
        }

        // Sync 2700K bulb halos
        if (refHalos && refHalos.material && refHalos.material.uniforms) {
          refHalos.material.uniforms.core.value = haloBase.core * m.haloCoreMul;
          refHalos.material.uniforms.tail.value = haloBase.tail * m.haloTailMul;
        }

        // Sync exterior ocean & sky shader
        if (refExterior && refExterior.setMoodExterior) {
          refExterior.setMoodExterior(m.exterior,m.hours);
        }

        // Sync Dafeiyu & Adult v17 character lights + sun shadow caster position
        if (refAvatar && refAvatar.lights) {
          const { hemi, sun, fill } = refAvatar.lights;
          const cl = m.charLights;
          hemi.color.setHex(cl.hemiSky);
          hemi.groundColor.setHex(cl.hemiGround);
          hemi.intensity = cl.hemiInt;
          sun.color.setHex(cl.sunColor);
          sun.intensity = cl.sunInt;
          sun.position.set(
            3.3 + sharedUniforms.uSunDir.value.x * 8.2,
            0.45 + sharedUniforms.uSunDir.value.y * 8.2,
            -2.7 + sharedUniforms.uSunDir.value.z * 8.2
          );
          sun.target.position.set(3.3, 0.45, -2.7);
          sun.target.updateMatrixWorld(true);
          fill.color.setHex(cl.fillColor);
          fill.intensity = cl.fillInt;
          if (refAvatar.shadow && refAvatar.shadow.material) {
            refAvatar.shadow.userData.light = .84 + cl.contactShadowOp * .42;
          }
          if (refAdultAvatar && refAdultAvatar.shadow && refAdultAvatar.shadow.material) {
            refAdultAvatar.shadow.userData.light = .84 + cl.contactShadowOp * .42;
          }
        }

        // Sync Blender AgX colour pass uniforms relative to baseline
        if (refColour && refColour.material && refColour.material.uniforms && colourBase) {
          const cu = refColour.material.uniforms;
          cu.exposureBoost.value = m.colour.exposureBoost;
          cu.hsvSat.value = m.colour.hsvSat;
          cu.liftLGG.value.set(
            colourBase.liftLGG.x * m.colour.liftScale[0],
            colourBase.liftLGG.y * m.colour.liftScale[1],
            colourBase.liftLGG.z * m.colour.liftScale[2]
          );
          cu.gain.value.set(
            colourBase.gain.x * m.colour.gainScale[0],
            colourBase.gain.y * m.colour.gainScale[1],
            colourBase.gain.z * m.colour.gainScale[2]
          );
        }

      }

      function cycleMood() {
        return applyMood((moodIdx + 1) % MOOD_PRESETS.length);
      }

      function setSize(w, h) {
        if (useBloom) post.setSize(w, h);
        dust.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      }

      function update(timeSec, camera, stateObj, tvActive) {
        sharedUniforms.uTime.value = timeSec;
        if(refAvatar?.root.visible)sharedUniforms.uOwnerPos.value.copy(refAvatar.root.position);
        else sharedUniforms.uOwnerPos.value.y=5;
        if(refAdultAvatar?.root.visible && refAdultAvatar.root.scale.y>.56)
          sharedUniforms.uVisitorPos.value.copy(refAdultAvatar.root.position);
        else sharedUniforms.uVisitorPos.value.y=5;
        if(transition){
          const k=Math.min(1,Math.max(0,(timeSec-transition.since)/.79));
          if(k===1){ setLight(transition.to);transition=null; }
          else setLight(blendLight(transition.from,transition.to,k*k*(3-2*k)));
        }
        sharedUniforms.uTvGlow.value = tvActive ? 1.0 : 0.0;
        const hideVolumetrics = !stateObj || stateObj.mode === 'overview' || !stateObj.halo;
        sunbeams.group.visible = !hideVolumetrics && sunbeams.uniforms.uBeamIntensity.value > 0.001;
        dust.points.visible = !hideVolumetrics && dust.uniforms.uDustIntensity.value > 0.01;
      }

      function renderPost(r, hdrTexture, haloEnabled) {
        if (!useBloom) return hdrTexture;
        return post.render(r, hdrTexture, haloEnabled);
      }

      return {
        sharedUniforms,
        surfaceShader: ROOM_FX_GLSL,
        MOOD_PRESETS,
        createRoomMaterial,
        createSouthWallInfill,
        attachSceneObjects,
        registerAdultAvatar,
        setMood: applyMood,
        cycleMood,
        setSize,
        update,
        renderPost,
        get currentMood() { return MOOD_PRESETS[moodIdx]; },
        get moodIndex() { return moodIdx; },
      };
    }

    return { createRoomFX, MOOD_PRESETS };
  };
})();
