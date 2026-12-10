(() => {
  'use strict';

  const VERT_SRC = `
    attribute vec2 aPos;
    varying vec2 vNdc;
    void main() {
      vNdc = aPos;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    varying vec2 vNdc;

    uniform sampler2D uTexDay;
    uniform sampler2D uTexBlue;
    uniform sampler2D uTexNight;

    uniform float uYaw;
    uniform float uPitch;
    uniform float uTanHalfY;
    uniform float uAspect;
    uniform float uWDay;
    uniform float uWBlue;
    uniform float uWNight;
    uniform float uNightVision;
    uniform float uTime;

    const float PI = 3.14159265359;
    const float TWO_PI = 6.28318530718;

    void main() {
      float cy = cos(uYaw);
      float sy = sin(uYaw);
      float cp = cos(uPitch);
      float sp = sin(uPitch);

      vec3 F = vec3(sy * cp, sp, cy * cp);
      vec3 R = vec3(cy, 0.0, -sy);
      vec3 U = vec3(-sy * sp, cp, -cy * sp);

      vec3 dir = normalize(F + vNdc.x * uTanHalfY * uAspect * R + vNdc.y * uTanHalfY * U);

      float lon = atan(dir.x, dir.z);
      float lat = asin(clamp(dir.y, -1.0, 1.0));
      float u = fract(0.5 + lon / TWO_PI);
      float v = clamp(0.5 - lat / PI, 0.001, 0.999);
      vec2 uv = vec2(u, v);

      vec3 cDay   = texture2D(uTexDay, uv).rgb;
      vec3 cBlue  = texture2D(uTexBlue, uv).rgb;
      vec3 cNight = texture2D(uTexNight, uv).rgb;

      vec3 col = cDay * uWDay + cBlue * uWBlue + cNight * uWNight;

      // Subtle living starlight shimmer in the upper night sky
      if (dir.y > 0.05 && uWNight > 0.12) {
        float lum = dot(cNight, vec3(0.299, 0.587, 0.114));
        if (lum > 0.30) {
          float tw = 0.93 + 0.15 * sin(uTime * 2.2 + u * 210.0 + v * 170.0);
          col *= mix(1.0, tw, uWNight * smoothstep(0.05, 0.24, dir.y));
        }
        // Subtle poetic Milky Way luminance breath in deep blackout
        float skyDepth = smoothstep(0.10, 0.55, dir.y);
        col += cNight * (0.045 * skyDepth * uWNight);
      }

      // Subtle warm glow breathing on blue-hour pavilion lamps
      if (uWBlue > 0.18 && dir.y < 0.38) {
        float warm = max(0.0, cBlue.r - cBlue.b * 1.12);
        float pulse = 1.0 + 0.042 * sin(uTime * 1.65 + u * 18.0);
        col += vec3(0.06, 0.035, 0.01) * warm * uWBlue * (pulse - 1.0) * 5.8;
      }

      // DarkSky observatory crimson-amber night vision transform
      if (uNightVision > 0.001) {
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 nv = vec3(pow(l, 0.92) * 1.08, pow(l, 1.28) * 0.34, pow(l, 1.55) * 0.19);
        col = mix(col, nv, uNightVision);
      }

      // Subtle cinema optical vignette
      float r2 = dot(vNdc, vNdc);
      col *= 1.0 - 0.16 * smoothstep(0.55, 1.85, r2);

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(err || 'Shader compile error');
    }
    return sh;
  }

  function createPlaceholderTex(gl, r, g, b) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, 255]));
    return tex;
  }

  class VRPanoramaEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.mode = 'webgl';
      this.gl = null;
      this.ctx2d = null;
      this._contextLost = false;
      this.images = { day: null, blue: null, night: null };
      this.imageUrls = { day: '', blue: '', night: '' };
      this.textures = {};
      this.ready = { day: false, blue: false, night: false };
      this.quality = { day: 'none', blue: 'none', night: 'none' };

      this.yaw = -45;
      this.pitch = -1;
      this.fov = 104;
      this.wDay = 0;
      this.wBlue = 1;
      this.wNight = 0;
      this.nightVision = 0;
      this.viewW = 390;
      this.viewH = 844;
      this._needsResize = true;
      this._cssFallback = null;
      this._cssLayers = {};

      this._initCSSFallback();
      this._bindContextEvents();
      this._initGL();
      this.invalidateSize();
      window.addEventListener('resize', () => this.invalidateSize());
      window.addEventListener('orientationchange', () => setTimeout(() => this.invalidateSize(), 120));
    }

    invalidateSize() {
      this._needsResize = true;
    }

    _initCSSFallback() {
      const parent = this.canvas && this.canvas.parentElement;
      if (!parent) return;
      const wrap = document.createElement('div');
      wrap.className = 'vr-css-fallback';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.hidden = true;
      ['day', 'blue', 'night'].forEach((k) => {
        const layer = document.createElement('div');
        layer.className = `vr-css-layer vr-css-${k}`;
        wrap.appendChild(layer);
        this._cssLayers[k] = layer;
      });
      parent.insertBefore(wrap, this.canvas);
      this._cssFallback = wrap;
    }

    _setCSSFallbackActive(active) {
      if (!this._cssFallback) return;
      this._cssFallback.hidden = !active;
      if (active) {
        this.canvas.style.opacity = '0';
      } else {
        this.canvas.style.opacity = '1';
      }
    }

    _bindContextEvents() {
      if (!this.canvas) return;
      this.canvas.addEventListener('webglcontextlost', (ev) => {
        ev.preventDefault();
        this._contextLost = true;
        this.mode = 'css-fallback';
        this._setCSSFallbackActive(true);
      }, false);

      this.canvas.addEventListener('webglcontextrestored', () => {
        this._contextLost = false;
        this._initGL();
        if (this.gl) {
          ['day', 'blue', 'night'].forEach((k) => {
            if (this.images[k]) this._uploadTexture(k, this.images[k]);
          });
          this.mode = 'webgl';
          this._setCSSFallbackActive(false);
          this.invalidateSize();
        }
      }, false);
    }

    _uploadTexture(key, img) {
      if (!this.gl || this._contextLost || !this.textures[key] || !img) return;
      const gl = this.gl;
      try {
        gl.bindTexture(gl.TEXTURE_2D, this.textures[key]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      } catch (_) {}
    }

    _initGL() {
      try {
        const gl = this.canvas.getContext('webgl', {
          antialias: true,
          alpha: false,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance'
        }) || this.canvas.getContext('experimental-webgl', {
          antialias: true,
          alpha: false,
          preserveDrawingBuffer: true
        });
        if (!gl || gl.isContextLost()) throw new Error('WebGL unavailable');
        this.gl = gl;
        this.mode = 'webgl';

        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
        }
        gl.useProgram(prog);
        this.prog = prog;

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        this.u = {
          texDay: gl.getUniformLocation(prog, 'uTexDay'),
          texBlue: gl.getUniformLocation(prog, 'uTexBlue'),
          texNight: gl.getUniformLocation(prog, 'uTexNight'),
          yaw: gl.getUniformLocation(prog, 'uYaw'),
          pitch: gl.getUniformLocation(prog, 'uPitch'),
          tanHalfY: gl.getUniformLocation(prog, 'uTanHalfY'),
          aspect: gl.getUniformLocation(prog, 'uAspect'),
          wDay: gl.getUniformLocation(prog, 'uWDay'),
          wBlue: gl.getUniformLocation(prog, 'uWBlue'),
          wNight: gl.getUniformLocation(prog, 'uWNight'),
          nv: gl.getUniformLocation(prog, 'uNightVision'),
          time: gl.getUniformLocation(prog, 'uTime')
        };

        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        this.textures.day = createPlaceholderTex(gl, 42, 74, 118);
        this.textures.blue = createPlaceholderTex(gl, 12, 20, 40);
        this.textures.night = createPlaceholderTex(gl, 5, 8, 18);

        gl.uniform1i(this.u.texDay, 0);
        gl.uniform1i(this.u.texBlue, 1);
        gl.uniform1i(this.u.texNight, 2);
        this._setCSSFallbackActive(false);
      } catch (_err) {
        this.gl = null;
        try {
          this.ctx2d = this.canvas.getContext('2d');
        } catch (_) {
          this.ctx2d = null;
        }
        if (this.ctx2d) {
          this.mode = '2d';
          this._setCSSFallbackActive(false);
        } else {
          this.mode = 'css-fallback';
          this._setCSSFallbackActive(true);
        }
      }
    }

    loadTexture(key, urls, onLoaded, opts = {}) {
      const candidates = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
      const targetQuality = opts.quality || 'hd';
      if (!candidates.length) {
        if (onLoaded) onLoaded(key, null, this.quality[key]);
        return;
      }
      const tryIndex = (idx) => {
        if (idx >= candidates.length) {
          if (onLoaded) onLoaded(key, null, this.quality[key]);
          return;
        }
        const url = candidates[idx];
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        try { img.fetchPriority = targetQuality === 'lite' ? 'high' : 'low'; } catch (_) {}
        img.onload = () => {
          // Never let a slower lite preview overwrite an already-loaded HD texture
          if (targetQuality === 'lite' && this.quality[key] === 'hd') {
            if (onLoaded) onLoaded(key, this.images[key], 'hd');
            return;
          }
          this.images[key] = img;
          this.imageUrls[key] = url;
          this.ready[key] = true;
          this.quality[key] = targetQuality;
          if (this._cssLayers[key]) {
            this._cssLayers[key].style.backgroundImage = `url("${url}")`;
          }
          if (this.gl && !this._contextLost) {
            this._uploadTexture(key, img);
          }
          if (onLoaded) onLoaded(key, img, targetQuality);
        };
        img.onerror = () => {
          tryIndex(idx + 1);
        };
        img.src = url;
      };
      tryIndex(0);
    }

    resize() {
      if (!this._needsResize) return;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.viewW = rect.width;
      this.viewH = rect.height;
      // Cap WebGL shader pixel ratio at 1.75x for locked 60fps on 3x iPhones & WeChat WKWebView
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      if (this.gl && !this._contextLost) this.gl.viewport(0, 0, w, h);
      this._needsResize = false;
    }

    getCameraBasis() {
      const yawR = this.yaw * Math.PI / 180;
      const pitchR = this.pitch * Math.PI / 180;
      const cy = Math.cos(yawR), sy = Math.sin(yawR);
      const cp = Math.cos(pitchR), sp = Math.sin(pitchR);
      const F = [sy * cp, sp, cy * cp];
      const R = [cy, 0, -sy];
      const U = [-sy * sp, cp, -cy * sp];
      const aspect = this.viewW && this.viewH ? this.viewW / this.viewH : 9 / 16;
      const tanHalfY = Math.tan((this.fov * Math.PI / 180) * 0.5);
      const tanHalfX = tanHalfY * aspect;
      return { F, R, U, tanHalfX, tanHalfY, width: this.viewW, height: this.viewH };
    }

    project(targetYawDeg, targetPitchDeg, basis) {
      const b = basis || this.getCameraBasis();
      const yr = targetYawDeg * Math.PI / 180;
      const pr = targetPitchDeg * Math.PI / 180;
      const cp = Math.cos(pr);
      const px = Math.sin(yr) * cp;
      const py = Math.sin(pr);
      const pz = Math.cos(yr) * cp;

      const cz = px * b.F[0] + py * b.F[1] + pz * b.F[2];
      if (cz <= 0.08) return null;
      const cx = px * b.R[0] + py * b.R[1] + pz * b.R[2];
      const cy = px * b.U[0] + py * b.U[1] + pz * b.U[2];

      const ndcX = cx / (cz * b.tanHalfX);
      const ndcY = cy / (cz * b.tanHalfY);
      return {
        x: (0.5 + 0.5 * ndcX) * b.width,
        y: (0.5 - 0.5 * ndcY) * b.height,
        inView: Math.abs(ndcX) <= 1.05 && Math.abs(ndcY) <= 1.05,
        ndcX,
        ndcY
      };
    }

    render(timeSec) {
      this.resize();
      if (this.gl && !this._contextLost) {
        const gl = this.gl;
        if (gl.isContextLost()) {
          this._contextLost = true;
          this.mode = 'css-fallback';
          this._setCSSFallbackActive(true);
          this._renderFallbackCSS();
          return;
        }
        const aspect = this.canvas.width / Math.max(1, this.canvas.height);
        const tanHalfY = Math.tan((this.fov * Math.PI / 180) * 0.5);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.day);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.blue);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.night);

        gl.uniform1f(this.u.yaw, this.yaw * Math.PI / 180);
        gl.uniform1f(this.u.pitch, this.pitch * Math.PI / 180);
        gl.uniform1f(this.u.tanHalfY, tanHalfY);
        gl.uniform1f(this.u.aspect, aspect);
        gl.uniform1f(this.u.wDay, this.wDay);
        gl.uniform1f(this.u.wBlue, this.wBlue);
        gl.uniform1f(this.u.wNight, this.wNight);
        gl.uniform1f(this.u.nv, this.nightVision);
        gl.uniform1f(this.u.time, timeSec || 0);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (this.mode === 'css-fallback' && this._cssFallback) {
        this._renderFallbackCSS();
      } else if (this.ctx2d) {
        this._renderFallback2D(this.ctx2d, this.canvas.width, this.canvas.height);
      }
    }

    _renderFallbackCSS() {
      if (!this._cssFallback) return;
      const normYaw = ((((this.yaw + 180) % 360) + 360) % 360) / 360;
      const posX = (normYaw * 100).toFixed(2);
      const posY = Math.max(4, Math.min(96, 50 - (this.pitch / 140) * 100)).toFixed(2);
      const scaleH = Math.max(115, Math.min(260, (180 / Math.max(58, this.fov)) * 100));
      const bgSize = `${(scaleH * 2).toFixed(1)}% ${scaleH.toFixed(1)}%`;
      const weights = { day: this.wDay, blue: this.wBlue, night: this.wNight };

      ['day', 'blue', 'night'].forEach((k) => {
        const el = this._cssLayers[k];
        if (!el) return;
        const alpha = weights[k];
        el.style.opacity = alpha > 0.005 ? alpha.toFixed(3) : '0';
        if (alpha > 0.005) {
          el.style.backgroundSize = bgSize;
          el.style.backgroundPosition = `${posX}% ${posY}%`;
        }
      });

      this._cssFallback.style.filter = this.nightVision > 0.1
        ? `sepia(1) saturate(${(1.8 + this.nightVision * 0.9).toFixed(2)}) hue-rotate(-36deg) brightness(${(1 - this.nightVision * 0.24).toFixed(2)})`
        : 'none';
    }

    _renderFallback2D(ctx, W, H) {
      ctx.fillStyle = '#070b16';
      ctx.fillRect(0, 0, W, H);
      const drawLayer = (img, alpha) => {
        if (!img || alpha <= 0.01) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        const normYaw = ((((this.yaw + 180) % 360) + 360) % 360) / 360;
        const viewW = Math.min(img.width, img.width * (this.fov / 360) * (W / Math.max(1, H)) * 1.15);
        const viewH = Math.min(img.height, img.height * (this.fov / 180));
        const sx = (normYaw * img.width - viewW / 2 + img.width) % img.width;
        const sy = Math.max(0, Math.min(img.height - viewH, (0.5 - this.pitch / 180) * img.height - viewH / 2));
        if (sx + viewW <= img.width) {
          ctx.drawImage(img, sx, sy, viewW, viewH, 0, 0, W, H);
        } else {
          const w1 = img.width - sx;
          const frac = w1 / viewW;
          ctx.drawImage(img, sx, sy, w1, viewH, 0, 0, W * frac, H);
          ctx.drawImage(img, 0, sy, viewW - w1, viewH, W * frac, 0, W * (1 - frac), H);
        }
        ctx.restore();
      };
      drawLayer(this.images.day, this.wDay);
      drawLayer(this.images.blue, this.wBlue);
      drawLayer(this.images.night, this.wNight);

      if (this.nightVision > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `rgba(215, 78, 52, ${(0.88 * this.nightVision).toFixed(2)})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    captureSnapshot(overlayCanvas) {
      const out = document.createElement('canvas');
      out.width = Math.max(390, this.canvas.width || Math.round(this.viewW * 1.5));
      out.height = Math.max(640, this.canvas.height || Math.round(this.viewH * 1.5));
      const ctx = out.getContext('2d');
      try {
        if (this.gl && !this._contextLost && !this.gl.isContextLost()) {
          ctx.drawImage(this.canvas, 0, 0, out.width, out.height);
        } else {
          this._renderFallback2D(ctx, out.width, out.height);
        }
        if (overlayCanvas && overlayCanvas.width && overlayCanvas.height) {
          ctx.drawImage(overlayCanvas, 0, 0, out.width, out.height);
        }
      } catch (_) {
        ctx.fillStyle = '#0b1224';
        ctx.fillRect(0, 0, out.width, out.height);
      }
      return out;
    }
  }

  globalThis.VRPanoramaEngine = VRPanoramaEngine;
})();
