/**
 * Canonical Zero-SDK WebGL2 Deformable Mesh Live2D Engine (`src/core/engine.js`)
 *
 * Shared single-source rendering engine for BOTH:
 * - Windows Electron v2 Desktop Pet (`src/renderer/`)
 * - Android WebView Bundle (`src/android/` -> `android-webview-bundle/`)
 *
 * Capabilities:
 * - Mobile-safe GLSL ES 3.00 shaders (`GL_FRAGMENT_PRECISION_HIGH` guard for Adreno/Mali)
 * - Per-part subdivided triangle meshes with lazy silhouette-hugging wireframe ("Show Mesh")
 * - Multi-region Hardware WebGL2 Stencil Buffer masking (`stencilBits >= 8`)
 * - Premultiplied alpha compositing on transparent frameless / overlay surfaces
 * - Smooth 2.5D Exploded Layer Breakdown mode ("Layer Split")
 * - Procedural anime blush & optional forehead cast shadow shader
 * - Configurable DPR cap (`setDprCap`), `MAX_TEXTURE_SIZE` upload guard, and live MVP projection (`projectPoint` / `unprojectViewportPoint`)
 */

const VS_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform mat4 u_mvp;
uniform float u_zOffset;
out vec2 v_uv;
// Optional second pass for the near sleeve, rotating at elbow then shoulder.
uniform vec4 u_sleeve;
vec2 hinge(vec2 p, vec2 pivot, float a) {
  float c = cos(a), s = sin(a);
  return pivot + mat2(c,s,-s,c)*(p-pivot);
}

void main() {
  v_uv = a_uv;
  vec2 point = a_pos;
  if (abs(u_sleeve.z) > 0.0) {
    vec2 elbow = u_sleeve.xy + vec2(sign(u_sleeve.z)*0.080,-0.077);
    float bend = smoothstep(0.21,0.34,a_uv.y);
    point = hinge(point, elbow, bend*u_sleeve.w);
    point = hinge(point, u_sleeve.xy, u_sleeve.z);
  }
  gl_Position = u_mvp * vec4(point, u_zOffset, 1.0);
}
`;

const FS_TEX_SRC = `#version 300 es
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform vec4 u_tint;
uniform int u_mode; // 0 = normal, 3 = soft cast shadow tint
uniform float u_blush;
uniform vec2 u_blushLeft;
uniform vec2 u_blushRight;
uniform vec2 u_blushRadius;
out vec4 outColor;

void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;
  if (u_mode >= 4 && u_mode <= 6) {
    // Trace the cuff and skirt boundary in the original body texture.
    float u=max(v_uv.x,1.0-v_uv.x), v=v_uv.y;
    float edge = v<0.32 ? 0.670 - 0.018*smoothstep(0.19,0.30,v) :
      (v<0.422 ? mix(0.652,0.735,(v-0.32)/0.102) : mix(0.735,0.829,clamp((v-0.422)/0.099,0.0,1.0)) + .036*smoothstep(.518,.530,v));
    bool sleeve = u>edge && v>0.146 && v<0.564;
    if ((u_mode == 5 && sleeve) || (u_mode != 5 && (!sleeve || (u_mode == 4) != (v_uv.x>0.5)))) discard;
  }
  vec3 rgb = c.rgb * u_tint.rgb;

  if (u_mode == 3) {
    // Soft cool-indigo anime forehead cast shadow
    vec3 shadowCol = vec3(0.24, 0.30, 0.48);
    float a = c.a * u_alpha * u_tint.a;
    outColor = vec4(shadowCol * a, a);
    return;
  }

  // Optional procedural anime cheek blush directly on face_base UVs
  if (u_blush > 0.001) {
    vec2 dL = (v_uv - u_blushLeft) / u_blushRadius;
    vec2 dR = (v_uv - u_blushRight) / u_blushRadius;
    float gL = exp(-2.3 * dot(dL, dL));
    float gR = exp(-2.3 * dot(dR, dR));
    float bAmt = clamp((gL + gR) * u_blush * 0.52, 0.0, 0.58);
    float hatchL = smoothstep(0.45, 0.75, gL) * smoothstep(0.65, 0.92, sin((v_uv.x * 165.0 + v_uv.y * 55.0) * 3.14159));
    float hatchR = smoothstep(0.45, 0.75, gR) * smoothstep(0.65, 0.92, sin((v_uv.x * 165.0 + v_uv.y * 55.0) * 3.14159));
    float hatch = (hatchL + hatchR) * u_blush * 0.22;
    vec3 blushColor = vec3(0.98, 0.44, 0.50);
    vec3 hatchColor = vec3(0.92, 0.30, 0.40);
    rgb = mix(rgb, blushColor, bAmt);
    rgb = mix(rgb, hatchColor, hatch);
  }

  float a = c.a * u_alpha * u_tint.a;
  outColor = vec4(rgb * a, a);
}
`;

const FS_WIRE_SRC = `#version 300 es
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = vec4(u_color.rgb * u_color.a, u_color.a);
}
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile error');
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog) || 'Program link error');
  }
  return prog;
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

function mat4Translate(x, y, z) {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

function mat4RotateY(rad) {
  const c = Math.cos(rad), s = Math.sin(rad);
  const m = new Float32Array(16);
  m[0] = c; m[2] = -s; m[5] = 1; m[8] = s; m[10] = c; m[15] = 1;
  return m;
}

function mat4RotateX(rad) {
  const c = Math.cos(rad), s = Math.sin(rad);
  const m = new Float32Array(16);
  m[0] = 1; m[5] = c; m[6] = s; m[9] = -s; m[10] = c; m[15] = 1;
  return m;
}

function mat4Scale(sx, sy, sz) {
  const m = new Float32Array(16);
  m[0] = sx; m[5] = sy; m[10] = sz; m[15] = 1;
  return m;
}

function ensureTextureWithinLimit(image, maxSize) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  if (w <= maxSize && h <= maxSize) return image;
  const scale = maxSize / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(w * scale));
  c.height = Math.max(1, Math.floor(h * scale));
  const ctx = c.getContext('2d');
  ctx.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

export class MeshLayer {
  constructor(gl, def, image, maxTextureSize = 4096, opts = {}) {
    this.gl = gl;
    this.id = def.id;
    this.label = def.label || def.id;
    this.group = def.group || 'base';
    this.visible = def.visible !== false;
    this.cols = def.cols || 20;
    this.rows = def.rows || 20;
    this.zOrder = def.zOrder ?? 0;
    this.explodeZ = def.explodeZ ?? 0;
    this.bbox = def.bbox || [0, 0, 1, 1];
    this.fullW = def.canvasW;
    this.fullH = def.canvasH;
    this.image = image;
    this.wireColor = def.wireColor || [0.35, 0.85, 1.0, 0.45];

    const uploadSrc = ensureTextureWithinLimit(image, maxTextureSize);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadSrc);
    gl.generateMipmap(gl.TEXTURE_2D);

    const aspect = this.fullW / this.fullH;
    const vxCount = (this.cols + 1) * (this.rows + 1);
    this.basePos = new Float32Array(vxCount * 2);
    this.uvNorm = new Float32Array(vxCount * 2);
    this.canvasUV = new Float32Array(vxCount * 2);
    this.vertexData = new Float32Array(vxCount * 4);

    const [bx0, by0, bx1, by1] = this.bbox;
    let idx = 0;
    for (let r = 0; r <= this.rows; r++) {
      const lv = r / this.rows;
      const cy = by0 + lv * (by1 - by0);
      const my = 1.0 - cy * 2.0;
      for (let c = 0; c <= this.cols; c++) {
        const lu = c / this.cols;
        const cx = bx0 + lu * (bx1 - bx0);
        const mx = (cx * 2.0 - 1.0) * aspect;
        this.basePos[idx * 2 + 0] = mx;
        this.basePos[idx * 2 + 1] = my;
        this.uvNorm[idx * 2 + 0] = lu;
        this.uvNorm[idx * 2 + 1] = lv;
        this.canvasUV[idx * 2 + 0] = cx;
        this.canvasUV[idx * 2 + 1] = cy;

        this.vertexData[idx * 4 + 0] = mx;
        this.vertexData[idx * 4 + 1] = my;
        this.vertexData[idx * 4 + 2] = lu;
        this.vertexData[idx * 4 + 3] = lv;
        idx++;
      }
    }

    const triIdx = [];
    const stride = this.cols + 1;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i0 = r * stride + c;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        triIdx.push(i0, i2, i1, i1, i2, i3);
      }
    }
    this.triCount = triIdx.length;
    this.wireCount = 0;
    this.eboWire = null;

    const tl = 0;
    const tr = this.cols;
    const bl = this.rows * stride;
    const br = this.rows * stride + this.cols;
    const borderIdx = [tl, tr, tr, br, br, bl, bl, tl];

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertexData, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    this.eboTri = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.eboTri);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triIdx), gl.STATIC_DRAW);

    this.eboBorder = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.eboBorder);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(borderIdx), gl.STATIC_DRAW);

    gl.bindVertexArray(null);

    if (opts.eagerWireframe) {
      this.ensureWireframe();
    }
  }

  // Lazily sample PNG alpha channel so "Show Mesh" hugs the real silhouette like Live2D Cubism
  // without incurring 2D canvas readback overhead on mobile startup when Show Mesh is off.
  ensureWireframe() {
    if (this.eboWire) return;
    const gl = this.gl;
    const image = this.image;
    const stride = this.cols + 1;
    const wireIdx = [];

    if (typeof document !== 'undefined' && image) {
      const tmpC = document.createElement('canvas');
      const sw = Math.max(1, Math.min(256, image.naturalWidth || image.width));
      const sh = Math.max(1, Math.min(256, image.naturalHeight || image.height));
      tmpC.width = sw;
      tmpC.height = sh;
      const tctx = tmpC.getContext('2d', { willReadFrequently: true });
      tctx.drawImage(image, 0, 0, sw, sh);
      const pxData = tctx.getImageData(0, 0, sw, sh).data;

      const quadOpaque = (c, r) => {
        const u0 = Math.max(0, Math.floor(((c - 0.35) / this.cols) * sw));
        const u1 = Math.min(sw - 1, Math.ceil(((c + 1.35) / this.cols) * sw));
        const v0 = Math.max(0, Math.floor(((r - 0.35) / this.rows) * sh));
        const v1 = Math.min(sh - 1, Math.ceil(((r + 1.35) / this.rows) * sh));
        for (let y = v0; y <= v1; y += 2) {
          for (let x = u0; x <= u1; x += 2) {
            if (pxData[(y * sw + x) * 4 + 3] > 18) return true;
          }
        }
        return false;
      };

      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (quadOpaque(c, r)) {
            const i0 = r * stride + c;
            const i1 = i0 + 1;
            const i2 = i0 + stride;
            const i3 = i2 + 1;
            wireIdx.push(i0, i1, i0, i2, i1, i2, i1, i3, i2, i3);
          }
        }
      }
    } else {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const i0 = r * stride + c;
          const i1 = i0 + 1;
          const i2 = i0 + stride;
          const i3 = i2 + 1;
          wireIdx.push(i0, i1, i0, i2, i1, i2, i1, i3, i2, i3);
        }
      }
    }

    this.wireCount = wireIdx.length;
    this.eboWire = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.eboWire);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(wireIdx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  deform(deformFn) {
    const n = (this.cols + 1) * (this.rows + 1);
    const out = [0, 0];
    for (let i = 0; i < n; i++) {
      const bx = this.basePos[i * 2];
      const by = this.basePos[i * 2 + 1];
      const lu = this.uvNorm[i * 2];
      const lv = this.uvNorm[i * 2 + 1];
      const cx = this.canvasUV[i * 2];
      const cy = this.canvasUV[i * 2 + 1];
      deformFn(bx, by, lu, lv, cx, cy, out);
      this.vertexData[i * 4 + 0] = out[0];
      this.vertexData[i * 4 + 1] = out[1];
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertexData);
  }
}

export class Live2DEngine {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.dprCap = typeof opts.dprCap === 'number' ? Math.max(0.5, Math.min(3.0, opts.dprCap)) : 2.0;
    this.eagerWireframe = !!opts.eagerWireframe;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      stencil: true,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    if (!gl) throw new Error('WebGL2 unavailable');

    this.gl = gl;
    this.stencilBits = gl.getParameter(gl.STENCIL_BITS) || 0;
    this.webglVersion = gl.getParameter(gl.VERSION) || 'WebGL2';
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gl.getParameter(gl.RENDERER) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    this.vendor = dbg
      ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || gl.getParameter(gl.VENDOR) || '')
      : String(gl.getParameter(gl.VENDOR) || '');

    this.progTex = createProgram(gl, VS_SRC, FS_TEX_SRC);
    this.progWire = createProgram(gl, VS_SRC, FS_WIRE_SRC);

    this.locTex = {
      mvp: gl.getUniformLocation(this.progTex, 'u_mvp'),
      zOffset: gl.getUniformLocation(this.progTex, 'u_zOffset'),
      tex: gl.getUniformLocation(this.progTex, 'u_tex'),
      alpha: gl.getUniformLocation(this.progTex, 'u_alpha'),
      tint: gl.getUniformLocation(this.progTex, 'u_tint'),
      sleeve: gl.getUniformLocation(this.progTex, 'u_sleeve'),
      mode: gl.getUniformLocation(this.progTex, 'u_mode'),
      blush: gl.getUniformLocation(this.progTex, 'u_blush'),
      blushLeft: gl.getUniformLocation(this.progTex, 'u_blushLeft'),
      blushRight: gl.getUniformLocation(this.progTex, 'u_blushRight'),
      blushRadius: gl.getUniformLocation(this.progTex, 'u_blushRadius'),
    };
    this.locWire = {
      mvp: gl.getUniformLocation(this.progWire, 'u_mvp'),
      zOffset: gl.getUniformLocation(this.progWire, 'u_zOffset'),
      color: gl.getUniformLocation(this.progWire, 'u_color'),
    };

    this.layers = [];
    this.layerMap = new Map();

    // Framing defaults (overridden by rig_manifest.json camera block when loaded)
    this.zoom = 1.03;
    this.panX = -0.02;
    this.panY = 0.03;
    this.explodeT = 0.0;
    this.showMesh = false;
    this.lastMVP = null;
  }

  setDprCap(cap) {
    const v = Number(cap);
    if (!Number.isFinite(v)) return this.dprCap;
    this.dprCap = Math.max(0.5, Math.min(3.0, v));
    this.resize();
    return this.dprCap;
  }

  getDpr() {
    const devDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    return Math.min(devDpr, this.dprCap);
  }

  addLayer(def, img, opts = {}) {
    const layer = new MeshLayer(this.gl, def, img, this.maxTextureSize, {
      eagerWireframe: opts.eagerWireframe ?? this.eagerWireframe,
    });
    this.layers.push(layer);
    this.layerMap.set(layer.id, layer);
    return layer;
  }

  resize() {
    const dpr = this.getDpr();
    const cssW = this.canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 360) || 360;
    const cssH = this.canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 460) || 460;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  getCanvasAspect() {
    const w = Math.max(1, this.canvas.width || this.canvas.clientWidth || 360);
    const h = Math.max(1, this.canvas.height || this.canvas.clientHeight || 460);
    return w / h;
  }

  computeMVP(aspectOverride = null) {
    const aspect = typeof aspectOverride === 'number' && Number.isFinite(aspectOverride) && aspectOverride > 0
      ? aspectOverride
      : this.getCanvasAspect();
    const fov = (34 * Math.PI) / 180;
    const dist = 3.36 / this.zoom;
    const proj = mat4Perspective(fov, aspect, 0.1, 40.0);

    const et = this.explodeT;
    if (et > 1e-4) {
      const yaw = -et * 0.52;
      const pitch = et * 0.08;
      const zoomAdjust = 1.0 - et * 0.18;

      let mv = mat4Translate(this.panX - et * 0.04, this.panY, -dist);
      mv = mat4Multiply(mv, mat4RotateX(pitch));
      mv = mat4Multiply(mv, mat4RotateY(yaw));
      mv = mat4Multiply(mv, mat4Scale(zoomAdjust, zoomAdjust, 1.0));
      return mat4Multiply(proj, mv);
    }

    const mv = mat4Translate(this.panX, this.panY, -dist);
    return mat4Multiply(proj, mv);
  }

  projectPoint(mx, my, zOff = 0, mvpOverride = null) {
    const m = mvpOverride || this.lastMVP || this.computeMVP();
    const cx = m[0] * mx + m[4] * my + m[8] * zOff + m[12];
    const cy = m[1] * mx + m[5] * my + m[9] * zOff + m[13];
    const cw = m[3] * mx + m[7] * my + m[11] * zOff + m[15];
    const invW = Math.abs(cw) > 1e-6 ? 1.0 / cw : 1.0;
    const ndcX = cx * invW;
    const ndcY = cy * invW;
    return [
      (ndcX + 1.0) * 0.5,
      (1.0 - ndcY) * 0.5,
    ];
  }

  unprojectViewportPoint(nx, ny, mvpOverride = null) {
    const ndcX = nx * 2.0 - 1.0;
    const ndcY = 1.0 - ny * 2.0;
    const m = mvpOverride || this.computeMVP();
    const a11 = m[0] - ndcX * m[3];
    const a12 = m[4] - ndcX * m[7];
    const b1 = ndcX * m[15] - m[12];
    const a21 = m[1] - ndcY * m[3];
    const a22 = m[5] - ndcY * m[7];
    const b2 = ndcY * m[15] - m[13];
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-6) return [0, 0];
    return [
      (b1 * a22 - a12 * b2) / det,
      (a11 * b2 - b1 * a21) / det,
    ];
  }

  render(drawList, blushCfg = null) {
    const gl = this.gl;
    this.resize();
    gl.clearColor(0, 0, 0, 0);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const mvp = this.computeMVP();
    this.lastMVP = mvp;
    const et = this.explodeT;

    for (const item of drawList) {
      const layer = this.layerMap.get(item.id);
      if (!layer || !layer.visible || item.alpha <= 0.004) continue;
      const zOff = et * layer.explodeZ * 0.14 + (item.zBias || 0);
      const ref = item.stencilRef ?? 1;

      if (item.writeStencil) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0xff);
        if (item.clearStencil !== false) {
          gl.clear(gl.STENCIL_BUFFER_BIT);
        }
        gl.stencilFunc(gl.ALWAYS, ref, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      } else if (item.useStencil) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0x00);
        gl.stencilFunc(gl.EQUAL, ref, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      } else {
        gl.disable(gl.STENCIL_TEST);
      }

      gl.useProgram(this.progTex);
      gl.uniformMatrix4fv(this.locTex.mvp, false, mvp);
      gl.uniform1f(this.locTex.zOffset, zOff);
      gl.uniform1f(this.locTex.alpha, item.alpha);
      if (item.sleeve) gl.uniform4fv(this.locTex.sleeve, item.sleeve);
      else gl.uniform4f(this.locTex.sleeve, 0,0,0,0);
      gl.uniform1i(this.locTex.mode, item.mode || 0);
      const tint = item.tint || [1, 1, 1, 1];
      gl.uniform4f(this.locTex.tint, tint[0], tint[1], tint[2], tint[3]);

      if (item.applyBlush && blushCfg) {
        gl.uniform1f(this.locTex.blush, item.blushAmount || 0);
        gl.uniform2f(this.locTex.blushLeft, blushCfg.left[0], blushCfg.left[1]);
        gl.uniform2f(this.locTex.blushRight, blushCfg.right[0], blushCfg.right[1]);
        gl.uniform2f(this.locTex.blushRadius, blushCfg.radius[0], blushCfg.radius[1]);
      } else {
        gl.uniform1f(this.locTex.blush, 0.0);
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, layer.tex);
      gl.uniform1i(this.locTex.tex, 0);

      gl.bindVertexArray(layer.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.eboTri);
      gl.drawElements(gl.TRIANGLES, layer.triCount, gl.UNSIGNED_SHORT, 0);

      if (et > 0.08 && !item.noBorder) {
        gl.disable(gl.STENCIL_TEST);
        gl.useProgram(this.progWire);
        gl.uniformMatrix4fv(this.locWire.mvp, false, mvp);
        gl.uniform1f(this.locWire.zOffset, zOff + 0.002);
        const bc = layer.wireColor;
        gl.uniform4f(this.locWire.color, bc[0], bc[1], bc[2], et * 0.55);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.eboBorder);
        gl.drawElements(gl.LINES, 8, gl.UNSIGNED_SHORT, 0);
      }
    }

    gl.disable(gl.STENCIL_TEST);

    // Optional live deforming silhouette-hugging mesh wireframe overlay ("Show Mesh")
    if (this.showMesh) {
      gl.useProgram(this.progWire);
      gl.uniformMatrix4fv(this.locWire.mvp, false, mvp);
      const drawnWire = new Set();
      for (const item of drawList) {
        if (drawnWire.has(item.id)) continue;
        const layer = this.layerMap.get(item.id);
        if (!layer || !layer.visible || item.alpha <= 0.15 || item.hideWire) continue;
        drawnWire.add(item.id);
        layer.ensureWireframe();
        if (!layer.eboWire || layer.wireCount <= 0) continue;
        const zOff = et * layer.explodeZ * 0.14 + 0.004;
        gl.uniform1f(this.locWire.zOffset, zOff);
        const wc = layer.wireColor;
        gl.uniform4f(this.locWire.color, wc[0], wc[1], wc[2], wc[3]);
        gl.bindVertexArray(layer.vao);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.eboWire);
        gl.drawElements(gl.LINES, layer.wireCount, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }
}
