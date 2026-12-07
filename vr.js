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
      if (dir.y > 0.06 && uWNight > 0.15) {
        float lum = dot(cNight, vec3(0.299, 0.587, 0.114));
        if (lum > 0.34) {
          float tw = 0.92 + 0.14 * sin(uTime * 2.4 + u * 210.0 + v * 170.0);
          col *= mix(1.0, tw, uWNight * smoothstep(0.06, 0.25, dir.y));
        }
      }

      // Subtle warm glow breathing on blue-hour lamps
      if (uWBlue > 0.2 && dir.y < 0.35) {
        float warm = max(0.0, cBlue.r - cBlue.b * 1.12);
        float pulse = 1.0 + 0.045 * sin(uTime * 1.7 + u * 18.0);
        col += vec3(0.06, 0.035, 0.01) * warm * uWBlue * (pulse - 1.0) * 6.0;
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
      this.images = { day: null, blue: null, night: null };
      this.textures = {};
      this.ready = { day: false, blue: false, night: false };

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

      this._initGL();
      this.invalidateSize();
      window.addEventListener('resize', () => this.invalidateSize());
      window.addEventListener('orientationchange', () => setTimeout(() => this.invalidateSize(), 120));
    }

    invalidateSize() {
      this._needsResize = true;
    }

    _initGL() {
      try {
        const gl = this.canvas.getContext('webgl', {
          antialias: true,
          alpha: false,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance'
        });
        if (!gl) throw new Error('WebGL unavailable');
        this.gl = gl;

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
      } catch (_err) {
        this.mode = '2d';
        this.gl = null;
        this.ctx2d = this.canvas.getContext('2d');
      }
    }

    loadTexture(key, url, onLoaded) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.images[key] = img;
        this.ready[key] = true;
        if (this.gl) {
          const gl = this.gl;
          gl.bindTexture(gl.TEXTURE_2D, this.textures[key]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }
        if (onLoaded) onLoaded(key, img);
      };
      img.src = url;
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
      if (this.gl) this.gl.viewport(0, 0, w, h);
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
      if (this.gl) {
        const gl = this.gl;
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
      } else if (this.ctx2d) {
        this._renderFallback2D();
      }
    }

    _renderFallback2D() {
      const ctx = this.ctx2d;
      const W = this.canvas.width, H = this.canvas.height;
      ctx.fillStyle = '#070b16';
      ctx.fillRect(0, 0, W, H);
      const drawLayer = (img, alpha) => {
        if (!img || alpha <= 0.01) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        const normYaw = ((((this.yaw + 180) % 360) + 360) % 360) / 360;
        const viewW = img.width * (this.fov / 360) * (W / Math.max(1, H)) * 1.15;
        const viewH = img.height * (this.fov / 180);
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
    }

    captureSnapshot(overlayCanvas) {
      const out = document.createElement('canvas');
      out.width = this.canvas.width;
      out.height = this.canvas.height;
      const ctx = out.getContext('2d');
      ctx.drawImage(this.canvas, 0, 0, out.width, out.height);
      if (overlayCanvas && overlayCanvas.width && overlayCanvas.height) {
        ctx.drawImage(overlayCanvas, 0, 0, out.width, out.height);
      }
      return out;
    }
  }

  globalThis.VRPanoramaEngine = VRPanoramaEngine;
})();
