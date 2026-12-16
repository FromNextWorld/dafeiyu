import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'

// The cottage scripts register factories lazily. Keep a single shared Three instance.
const __t667u_mods = window.__t667u_mods = Object.create(null)
const loaded = new Map()
function __t667u_req(id) {
  if (!loaded.has(id)) {
    const factory = __t667u_mods[id]
    if (!factory) throw Error('Missing module '+id)
    loaded.set(id, factory())
  }
  return loaded.get(id)
}
window.__t667u_req = __t667u_req
__t667u_mods['vendor/three/three.module.js'] = () => THREE
__t667u_mods['vendor/three/three.core.js'] = () => THREE
__t667u_mods['vendor/three/addons/controls/OrbitControls.js'] = () => ({ OrbitControls })
__t667u_mods['vendor/three/addons/loaders/GLTFLoader.js'] = () => ({ GLTFLoader })
__t667u_mods['vendor/three/addons/utils/SkeletonUtils.js'] = () => SkeletonUtils
__t667u_mods['vendor/three/addons/utils/BufferGeometryUtils.js'] = () => BufferGeometryUtils

__t667u_mods["js/fur.js"] = function () {
"use strict";
// t665u — real-time shell fur for the 11 surfaces that carry geometry-nodes fur in the 0164 blend (FUR0160_fibres):
// nest rim / seat / cloud backs, side cushion, rug pile, cushions, throw. Per surface the blend's own numbers are used:
// fibre length, density (-> strand cell size), clump amount + scale, root->tip shading curve f(h) = mapRange(h^0.7),
// "Min Normal Z" (rug: top faces only, seat: upward faces) and the tail-exit corridor (no fur there).
// Colour/light come from the same baked atlases as the surface (albedo of the fur material at the tip x baked light).
// Shells fade out with distance (beyond ~2.5 m the baked surface alone reads the same and shells would only shimmer).
// t667u: strand edges + distance fade are coverage (alpha-to-coverage under MSAA), shell height from gl_InstanceID (run-time shell
// count), dark-speck guard on the light lookup.
const THREE = __t667u_req("vendor/three/three.module.js");

function buildFurShells(mesh, info, maps, opts) {
  const src = mesh.geometry;
  const pos = src.attributes.position, nor = src.attributes.normal, uv = src.attributes.uv;
  const idx = src.index ? src.index.array : null;
  const triCount = idx ? idx.length / 3 : pos.count / 3;
  const minNZ = info['Min Normal Z'] ?? -2;
  // keep triangles whose (Blender) face normal z >= Min Normal Z  (three.js y = Blender z)
  const keep = [];
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx[3 * t] : 3 * t, i1 = idx ? idx[3 * t + 1] : 3 * t + 1, i2 = idx ? idx[3 * t + 2] : 3 * t + 2;
    if (minNZ > -1.5) {
      const ny = (nor.getY(i0) + nor.getY(i1) + nor.getY(i2)) / 3;     // three.js y = Blender z
      if (ny < minNZ) continue;
    }
    keep.push(i0, i1, i2);
  }
  if (!keep.length) return null;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', pos);
  g.setAttribute('normal', nor);
  g.setAttribute('uv', uv);
  g.setIndex(keep);
  // t667u: shell height from gl_InstanceID / shellCount, so the quality governor can change the number of shells at run time
  const N = opts.shells;
  g.instanceCount = N;
  g.boundingSphere = src.boundingSphere ? src.boundingSphere.clone() : null;

  const rt = (info.shading && info.shading.root_tip) || { power: 0.7, to_min: 0.8, to_max: 1.0 };
  const L = info.Length * (1 + 0.5 * (info['Length Random'] || 0));     // max fibre length
  const cellsPerM = Math.sqrt(info.Density) * opts.cellScale;          // strand cells per metre
  const cellsPerUV = cellsPerM / opts.uvPerMetre;
  const corr = info.Corridor ? new THREE.Vector3(info['Corridor X0'], info['Corridor X1'], info['Corridor Y0']) : new THREE.Vector3(1, 0, 0);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: {
      albedoMap: { value: maps.albedo }, lightMap: { value: maps.light }, rgbmM: { value: maps.M },
      furLen: { value: L }, cellsPerUV: { value: cellsPerUV },
      clump: { value: info.Clump || 0 }, clumpCellsPerUV: { value: (info['Clump Scale'] || 100) / opts.uvPerMetre * 0.5 },
      rootTip: { value: new THREE.Vector3(rt.power, rt.to_min, rt.to_max) },
      corridor: { value: corr }, fadeNear: { value: opts.fadeNear }, fadeFar: { value: opts.fadeFar },
      gain: { value: opts.gain || 1.0 }, tint: { value: new THREE.Vector3(...(opts.tint || [1, 1, 1])) },
      shellCount: { value: N }, a2c: { value: opts.a2c ? 1 : 0 },
    },
    vertexShader: /* glsl */`
      centroid out vec2 vUv; out float vH; out vec3 vW;
      uniform float furLen, shellCount;
      void main() {
        float shellH = float(gl_InstanceID + 1) / shellCount;
        vUv = uv; vH = shellH;
        vec3 p = position + normal * (shellH * furLen);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      precision highp float;
      centroid in vec2 vUv; in float vH; in vec3 vW;
      out vec4 outColor;
      uniform sampler2D albedoMap, lightMap;
      uniform float rgbmM, cellsPerUV, clump, clumpCellsPerUV, fadeNear, fadeFar, gain, a2c;
      uniform vec3 rootTip, corridor, tint;
      float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      vec2 h22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
      vec3 rgbmAt(vec2 uv) { vec4 l = texture(lightMap, uv); return l.rgb * l.a * rgbmM; }
      void main() {
        float dist = distance(vW, cameraPosition);
        float fade = 1.0 - smoothstep(fadeNear, fadeFar, dist);
        vec3 pB = vec3(vW.x, -vW.z, vW.y);
        // clumps: strands in a clump share a height boost (tufty fleece) and lean together
        float cl = vnoise(vUv * clumpCellsPerUV);
        float tuft = mix(1.0, 0.55 + 0.9 * cl, clump);
        vec2 lean = (vec2(vnoise(vUv * clumpCellsPerUV + 17.3), vnoise(vUv * clumpCellsPerUV - 9.1)) - 0.5) * clump * 0.9 * vH;
        vec2 cell = vUv * cellsPerUV + lean;
        vec2 ci = floor(cell), cf = fract(cell);
        float hmax = (0.45 + 0.55 * h12(ci + 3.17)) * tuft;
        vec2 ctr = 0.2 + 0.6 * h22(ci);
        float rad = mix(0.46, 0.14, vH / max(hmax, 1e-3));
        float d = distance(cf, ctr);
        float aa = clamp(fwidth(d), 1e-4, 0.5);                            // (derivatives before any discard)
        // t667u: soft strand edge + distance fade as coverage (alpha-to-coverage with MSAA) instead of hard / random discards:
        // the strands no longer sparkle, and the fade-out between 1.8 and 3.2 m is smooth instead of a random screen door
        float cov = (1.0 - smoothstep(rad - aa, rad + aa, d)) * fade;
        if (corridor.x < corridor.y && pB.x > corridor.x && pB.x < corridor.y && pB.y > corridor.z) discard;
        if (vH > hmax) discard;
        if (a2c > 0.5) { if (cov < 0.02) discard; }
        else { if (d > rad || h12(ci + floor(vH * 8.0) * 0.37 + 0.5) > fade) discard; cov = 1.0; }     // no MSAA: t665u behaviour
        vec3 alb = texture(albedoMap, vUv).rgb * tint;
        vec3 light = rgbmAt(vUv);
        // t667u: strands that grow out of near-buried texels (where cushion lobes intersect) used to come out almost black;
        // keep their light at no less than 70 % of the brightest texel 2 texels around
        vec2 tx = 2.0 / vec2(textureSize(lightMap, 0));
        vec3 nb = max(max(rgbmAt(vUv + vec2(tx.x, 0.0)), rgbmAt(vUv - vec2(tx.x, 0.0))), max(rgbmAt(vUv + vec2(0.0, tx.y)), rgbmAt(vUv - vec2(0.0, tx.y))));
        light = max(light, 0.7 * nb);
        float s = mix(rootTip.y, rootTip.z, pow(vH, rootTip.x));            // same root->tip factor as the fur material
        s *= mix(0.94, 1.04, h12(ci + 11.0));                              // per-strand variation (Random 0.92..1.08)
        outColor = vec4(alb * light * s * gain, cov);
      }`,
  });
  mat.alphaToCoverage = !!opts.a2c;
  const shells = new THREE.Mesh(g, mat);
  shells.name = mesh.name + '__fur';
  shells.frustumCulled = false;
  shells.renderOrder = 1;
  shells.userData.furOf = mesh.name;
  shells.userData.setShells = (n) => { g.instanceCount = n; mat.uniforms.shellCount.value = n; };   // t667u
  return shells;
}

return {
  "buildFurShells": buildFurShells
};
};

__t667u_mods["js/colour.js"] = function () {
"use strict";
// t665u — final colour pass: the same pipeline as the 0164 Cycles look-ats.
// HDR linear radiance -> Color Balance (lift/gamma/gain) -> Hue/Sat/Val (sat 1.3) -> Hue Correct (curves sampled from Blender)
// -> view transform LUT (exposure 0.78, AgX, look "AgX - High Contrast", sRGB display; made by Blender's own OCIO).
// The grade formulas are Blender's (BLI math_color + compositor ops), checked in numpy against a Cycles render (< 1/255).
const THREE = __t667u_req("vendor/three/three.module.js");

async function createColourPass(base) {
  const meta = await (await fetch(base + 'lut_t665u.json')).json();
  const N = meta.N;
  const lutBuf = new Uint8Array(await (await fetch(base + meta.lut_file)).arrayBuffer());
  const lut = new THREE.Data3DTexture(lutBuf, N, N, N);
  lut.format = THREE.RGBAFormat;
  lut.type = THREE.UnsignedByteType;
  lut.minFilter = lut.magFilter = THREE.LinearFilter;
  lut.wrapS = lut.wrapT = lut.wrapR = THREE.ClampToEdgeWrapping;
  lut.unpackAlignment = 1;
  lut.needsUpdate = true;

  const hc = meta.hue_correct;
  const n = hc.n;
  const curve = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    curve[i * 4] = hc.H[i]; curve[i * 4 + 1] = hc.S[i]; curve[i * 4 + 2] = hc.V[i]; curve[i * 4 + 3] = 1;
  }
  const hcTex = new THREE.DataTexture(curve, n, 1, THREE.RGBAFormat, THREE.FloatType);
  hcTex.minFilter = hcTex.magFilter = THREE.NearestFilter;
  hcTex.needsUpdate = true;

  const g = meta.grade;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false, depthWrite: false,
    uniforms: {
      tHDR: { value: null },
      tLUT: { value: lut },
      tHC: { value: hcTex },
      hcN: { value: n },
      lutN: { value: N },
      logMin: { value: meta.log_min },
      logMax: { value: meta.log_max },
      liftLGG: { value: new THREE.Vector3(...g.lift_lgg) },
      gain: { value: new THREE.Vector3(...g.gain) },
      gammaInv: { value: new THREE.Vector3(...g.gamma_inv) },
      hsvSat: { value: g.hsv_sat },
      hsvHue: { value: g.hsv_hue },
      hsvVal: { value: g.hsv_val },
      exposureBoost: { value: 1.0 },   // 1 = the 0164 look (exposure 0.78 is inside the LUT)
      frame: { value: 0 },
    },
    vertexShader: /* glsl */`
      out vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      precision highp sampler3D;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D tHDR;
      uniform sampler3D tLUT;
      uniform sampler2D tHC;
      uniform float hcN, lutN, logMin, logMax, hsvSat, hsvHue, hsvVal, exposureBoost, frame;
      uniform vec3 liftLGG, gain, gammaInv;

      float lin2srgb(float c) { return c < 0.0031308 ? (c < 0.0 ? 0.0 : c * 12.92) : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }
      float srgb2lin(float c) { return c < 0.04045 ? (c < 0.0 ? 0.0 : c / 12.92) : pow((c + 0.055) / 1.055, 2.4); }
      vec3 rgb2hsv(vec3 c) {               // Blender rgb_to_hsv
        float r = c.r, g = c.g, b = c.b, k = 0.0, t;
        if (g < b) { t = g; g = b; b = t; k = -1.0; }
        float min_gb = b;
        if (r < g) { t = r; r = g; g = t; k = -2.0 / 6.0 - k; min_gb = min(g, b); }
        float chroma = r - min_gb;
        return vec3(abs(k + (g - b) / (6.0 * chroma + 1e-20)), chroma / (r + 1e-20), r);
      }
      vec3 hsv2rgb(vec3 hsv) {             // Blender hsv_to_rgb
        float h = hsv.x, s = hsv.y, v = hsv.z;
        float nr = clamp(abs(h * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        float ng = clamp(2.0 - abs(h * 6.0 - 2.0), 0.0, 1.0);
        float nb = clamp(2.0 - abs(h * 6.0 - 4.0), 0.0, 1.0);
        return vec3(((nr - 1.0) * s + 1.0) * v, ((ng - 1.0) * s + 1.0) * v, ((nb - 1.0) * s + 1.0) * v);
      }
      vec3 hueCurves(float p) {            // linear interpolation of the 1024-sample curves (as the numpy model)
        float x = clamp(p, 0.0, 1.0) * (hcN - 1.0);
        float i0 = min(floor(x), hcN - 2.0);
        float f = x - i0;
        vec3 a = texelFetch(tHC, ivec2(int(i0), 0), 0).rgb;
        vec3 b = texelFetch(tHC, ivec2(int(i0) + 1, 0), 0).rgb;
        return mix(a, b, f);
      }
      float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main() {
        vec3 c = max(texture(tHDR, vUv).rgb * exposureBoost, 0.0);
        // Color Balance, lift/gamma/gain (Blender: x = ((srgb(in) - 1) * (2 - lift) + 1) * gain; out = lin(x)^(1/gamma))
        vec3 x = vec3(lin2srgb(c.r), lin2srgb(c.g), lin2srgb(c.b));
        x = max(((x - 1.0) * liftLGG + 1.0) * gain, 0.0);
        c = pow(vec3(srgb2lin(x.r), srgb2lin(x.g), srgb2lin(x.b)), gammaInv);
        // Hue/Saturation/Value (no clamp on S; negatives clamped after HSV->RGB)
        vec3 hsv = rgb2hsv(c);
        hsv.x += hsvHue - 0.5;
        hsv.x = hsv.x > 1.0 ? hsv.x - 1.0 : (hsv.x < 0.0 ? hsv.x + 1.0 : hsv.x);
        hsv.y *= hsvSat; hsv.z *= hsvVal;
        c = max(hsv2rgb(hsv), 0.0);
        // Hue Correct (curves parametrised by hue; S and V scaled by 2f; S clamped)
        hsv = rgb2hsv(c);
        vec3 f = hueCurves(hsv.x);
        hsv.x += f.r - 0.5; hsv.y *= f.g * 2.0; hsv.z *= f.b * 2.0;
        hsv.x -= floor(hsv.x);
        hsv.y = clamp(hsv.y, 0.0, 1.0);
        c = max(hsv2rgb(hsv), 0.0);
        // view transform (exposure + AgX High Contrast + sRGB) from Blender's LUT, log2 domain
        vec3 t = clamp((log2(max(c, vec3(1e-30))) - logMin) / (logMax - logMin), 0.0, 1.0);
        vec3 o = texture(tLUT, (t * (lutN - 1.0) + 0.5) / lutN).rgb;
        o += (hash12(gl_FragCoord.xy + frame * 17.0) - 0.5) / 255.0;    // dither against banding
        outColor = vec4(o, 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    material, scene, camera,
    render(renderer, hdrTexture, frame) {
      material.uniforms.tHDR.value = hdrTexture;
      material.uniforms.frame.value = frame % 64;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}

return {
  "createColourPass": createColourPass
};
};

