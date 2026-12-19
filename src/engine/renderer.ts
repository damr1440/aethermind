import { FULLSCREEN_VERT } from './shaders/fullscreen.vert';
import { RAYTRACE_FRAG } from './shaders/raytrace.frag';
import { TEMPORAL_FRAG } from './shaders/temporal.frag';
import { DENOISE_FRAG } from './shaders/denoise.frag';
import { BLOOM_EXTRACT_FRAG, BLOOM_BLUR_FRAG } from './shaders/bloom.frag';
import { COMPOSITE_FRAG } from './shaders/composite.frag';
import { RenderFrameState, RenderSettings, RenderStats, QUALITY_PRESETS } from './types';

interface ProgramBundle {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
}

const MAX_ENEMIES = 10;
const MAX_CIPHERS = 4;
const MAX_BEAMS = 8;
const MAX_ORBS = 12;
const MAX_LIGHTS = 8;

export class RayTracingRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private quadVao: WebGLVertexArrayObject;
  private quadVbo: WebGLBuffer;

  private rtProg: ProgramBundle;
  private temporalProg: ProgramBundle;
  private denoiseProg: ProgramBundle;
  private bloomExtractProg: ProgramBundle;
  private bloomBlurProg: ProgramBundle;
  private compositeProg: ProgramBundle;

  private useFloatBuffers = false;
  private rendererName = 'WebGL2 GPU';
  private isSoftwareRenderer = false;
  private frameFence: WebGLSync | null = null;
  private frameSubmitTime = 0;
  private lastCompletedTime = 0;
  private lastStats: RenderStats;

  // Render target dimensions (scaled internal ray-tracing resolution)
  private rtWidth = 640;
  private rtHeight = 360;
  private bloomWidth = 320;
  private bloomHeight = 180;
  private pingPong = 0;
  private historyValid = false;

  // Framebuffers & Textures
  private rtFbo: [WebGLFramebuffer | null, WebGLFramebuffer | null] = [null, null];
  private rtColorTex: [WebGLTexture | null, WebGLTexture | null] = [null, null];
  private rtNormalTex: [WebGLTexture | null, WebGLTexture | null] = [null, null];

  private histFbo: [WebGLFramebuffer | null, WebGLFramebuffer | null] = [null, null];
  private histColorTex: [WebGLTexture | null, WebGLTexture | null] = [null, null];

  private denoiseFbo: WebGLFramebuffer | null = null;
  private denoiseTex: WebGLTexture | null = null;

  private bloomFboA: WebGLFramebuffer | null = null;
  private bloomTexA: WebGLTexture | null = null;
  private bloomFboB: WebGLFramebuffer | null = null;
  private bloomTexB: WebGLTexture | null = null;

  // Pre-allocated zero-GC uniform upload buffers
  private enemyPosBuf = new Float32Array(MAX_ENEMIES * 4);
  private enemyMetaBuf = new Float32Array(MAX_ENEMIES * 4);
  private cipherPosBuf = new Float32Array(MAX_CIPHERS * 4);
  private cipherMetaBuf = new Float32Array(MAX_CIPHERS * 4);
  private beamStartBuf = new Float32Array(MAX_BEAMS * 4);
  private beamEndBuf = new Float32Array(MAX_BEAMS * 4);
  private beamColorBuf = new Float32Array(MAX_BEAMS * 4);
  private orbPosBuf = new Float32Array(MAX_ORBS * 4);
  private orbColorBuf = new Float32Array(MAX_ORBS * 4);
  private lightPosBuf = new Float32Array(MAX_LIGHTS * 4);
  private lightColorBuf = new Float32Array(MAX_LIGHTS * 4);

  // Adaptive resolution & telemetry
  private settings: RenderSettings;
  private dynamicScale = 0.75;
  private smoothedFrameMs = 16.6;

  constructor(canvas: HTMLCanvasElement, initialSettings?: Partial<RenderSettings>) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is required for AETHERMIND Real-Time Ray Tracing.');
    }
    this.gl = gl;

    // Inspect GPU / Software renderer info & float framebuffer extensions
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      this.rendererName = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || 'WebGL2 GPU');
    } else {
      this.rendererName = String(gl.getParameter(gl.RENDERER) || 'WebGL2 GPU');
    }
    this.isSoftwareRenderer = /swiftshader|llvmpipe|software|mesa offscreen/i.test(this.rendererName);

    const extColorFloat = gl.getExtension('EXT_color_buffer_float');
    const extColorHalf = gl.getExtension('EXT_color_buffer_half_float');
    this.useFloatBuffers = Boolean(extColorFloat || extColorHalf);

    // Smart initial preset: High (2-bounce RT, 75% scale) on hardware GPUs;
    // crisp responsive 1-bounce + water reflections + god rays on SwiftShader CPU with fenceSync pacing!
    const defaultQuality = this.isSoftwareRenderer ? 'performance' : 'high';
    const preset = QUALITY_PRESETS[defaultQuality];
    this.settings = {
      quality: defaultQuality,
      renderScale: this.isSoftwareRenderer ? 0.28 : preset.renderScale,
      maxBounces: this.isSoftwareRenderer ? 1 : preset.maxBounces,
      volumetrics: true,
      temporalDenoiser: true,
      spatialDenoiser: !this.isSoftwareRenderer,
      bloomIntensity: 0.26,
      atmosphere: 0,
      debugMode: 0,
      adaptiveResolution: !this.isSoftwareRenderer,
      ...initialSettings,
    };
    this.dynamicScale = this.settings.renderScale;
    this.lastStats = {
      fps: 60,
      frameMs: 16.6,
      renderWidth: this.rtWidth,
      renderHeight: this.rtHeight,
      raysPerSecondM: 0,
      rendererName: this.rendererName,
      isSoftwareRenderer: this.isSoftwareRenderer,
      floatBufferSupported: this.useFloatBuffers,
    };

    // Create explicit fullscreen triangle VAO + VBO (100% compatible with ANGLE/Vulkan/SwiftShader!)
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('Failed to create fullscreen VAO/VBO');
    this.quadVao = vao;
    this.quadVbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    // Compile all 6 ray-tracing & post-processing pipeline shaders
    this.rtProg = this.createProgram('raytrace', FULLSCREEN_VERT, RAYTRACE_FRAG);
    this.temporalProg = this.createProgram('temporal', FULLSCREEN_VERT, TEMPORAL_FRAG);
    this.denoiseProg = this.createProgram('denoise', FULLSCREEN_VERT, DENOISE_FRAG);
    this.bloomExtractProg = this.createProgram('bloom_extract', FULLSCREEN_VERT, BLOOM_EXTRACT_FRAG);
    this.bloomBlurProg = this.createProgram('bloom_blur', FULLSCREEN_VERT, BLOOM_BLUR_FRAG);
    this.compositeProg = this.createProgram('composite', FULLSCREEN_VERT, COMPOSITE_FRAG);

    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  }

  public getSettings(): RenderSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<RenderSettings>): void {
    if (patch.quality && patch.quality !== this.settings.quality) {
      const p = QUALITY_PRESETS[patch.quality];
      this.settings = { ...this.settings, ...p, ...patch };
      this.dynamicScale = this.settings.renderScale;
    } else {
      this.settings = { ...this.settings, ...patch };
      if (patch.renderScale !== undefined) {
        this.dynamicScale = patch.renderScale;
      }
    }
    this.historyValid = false;
    this.rebuildTargetsIfNeeded();
  }

  public invalidateHistory(): void {
    this.historyValid = false;
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.isSoftwareRenderer ? 1 : 1.75);
    const w = Math.max(320, Math.floor(cssWidth * dpr));
    const h = Math.max(200, Math.floor(cssHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.rebuildTargetsIfNeeded();
  }

  private rebuildTargetsIfNeeded(): void {
    const scale = Math.max(0.24, Math.min(1.0, this.dynamicScale));
    const targetW = Math.max(220, Math.floor(this.canvas.width * scale));
    const targetH = Math.max(124, Math.floor(this.canvas.height * scale));
    if (
      targetW === this.rtWidth &&
      targetH === this.rtHeight &&
      this.rtFbo[0] !== null
    ) {
      return;
    }
    this.rtWidth = targetW;
    this.rtHeight = targetH;
    this.bloomWidth = Math.max(110, Math.floor(targetW * 0.5));
    this.bloomHeight = Math.max(62, Math.floor(targetH * 0.5));
    this.allocateFramebuffers();
    this.historyValid = false;
  }

  private allocateFramebuffers(): void {
    const gl = this.gl;
    this.unbindTextures();
    this.disposeFramebuffers();

    const tryBuild = (useFloat: boolean): boolean => {
      const makeTex = (w: number, h: number, useLinear: boolean): WebGLTexture => {
        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const internalFormat = useFloat ? gl.RGBA16F : gl.RGBA8;
        const type = useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
        // RGBA16F linear filtering is core in WebGL2!
        const filter = useLinear ? gl.LINEAR : gl.NEAREST;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return tex;
      };

      const makeSingleFbo = (tex: WebGLTexture): WebGLFramebuffer | null => {
        const fbo = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          return null;
        }
        return fbo;
      };

      for (let i = 0; i < 2; i++) {
        this.rtColorTex[i] = makeTex(this.rtWidth, this.rtHeight, true);
        this.rtNormalTex[i] = makeTex(this.rtWidth, this.rtHeight, false);

        const fbo = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.rtColorTex[i], 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.rtNormalTex[i], 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          gl.deleteFramebuffer(fbo);
          return false;
        }
        this.rtFbo[i] = fbo;

        this.histColorTex[i] = makeTex(this.rtWidth, this.rtHeight, true);
        this.histFbo[i] = makeSingleFbo(this.histColorTex[i]!);
        if (!this.histFbo[i]) return false;
      }

      this.denoiseTex = makeTex(this.rtWidth, this.rtHeight, true);
      this.denoiseFbo = makeSingleFbo(this.denoiseTex);
      if (!this.denoiseFbo) return false;

      this.bloomTexA = makeTex(this.bloomWidth, this.bloomHeight, true);
      this.bloomFboA = makeSingleFbo(this.bloomTexA);
      this.bloomTexB = makeTex(this.bloomWidth, this.bloomHeight, true);
      this.bloomFboB = makeSingleFbo(this.bloomTexB);
      if (!this.bloomFboA || !this.bloomFboB) return false;

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    };

    if (this.useFloatBuffers) {
      if (!tryBuild(true)) {
        console.warn('RGBA16F FBO incomplete; falling back cleanly to RGBA8 pipeline.');
        this.useFloatBuffers = false;
        this.disposeFramebuffers();
        tryBuild(false);
      }
    } else {
      tryBuild(false);
    }
  }

  private disposeFramebuffers(): void {
    const gl = this.gl;
    for (let i = 0; i < 2; i++) {
      if (this.rtFbo[i]) gl.deleteFramebuffer(this.rtFbo[i]);
      if (this.rtColorTex[i]) gl.deleteTexture(this.rtColorTex[i]);
      if (this.rtNormalTex[i]) gl.deleteTexture(this.rtNormalTex[i]);
      if (this.histFbo[i]) gl.deleteFramebuffer(this.histFbo[i]);
      if (this.histColorTex[i]) gl.deleteTexture(this.histColorTex[i]);
      this.rtFbo[i] = null;
      this.rtColorTex[i] = null;
      this.rtNormalTex[i] = null;
      this.histFbo[i] = null;
      this.histColorTex[i] = null;
    }
    if (this.denoiseFbo) gl.deleteFramebuffer(this.denoiseFbo);
    if (this.denoiseTex) gl.deleteTexture(this.denoiseTex);
    if (this.bloomFboA) gl.deleteFramebuffer(this.bloomFboA);
    if (this.bloomTexA) gl.deleteTexture(this.bloomTexA);
    if (this.bloomFboB) gl.deleteFramebuffer(this.bloomFboB);
    if (this.bloomTexB) gl.deleteTexture(this.bloomTexB);
    this.denoiseFbo = null;
    this.denoiseTex = null;
    this.bloomFboA = null;
    this.bloomTexA = null;
    this.bloomFboB = null;
    this.bloomTexB = null;
  }

  private createProgram(label: string, vertSrc: string, fragSrc: string): ProgramBundle {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertSrc, `${label}.vert`);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragSrc, `${label}.frag`);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Shader link failed (${label}): ${info}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { program: prog, uniforms: new Map() };
  }

  private compileShader(type: number, source: string, label: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
      gl.deleteShader(shader);
      throw new Error(`Shader compile failed (${label}):\n${log}`);
    }
    return shader;
  }

  private uLoc(bundle: ProgramBundle, name: string): WebGLUniformLocation | null {
    if (bundle.uniforms.has(name)) return bundle.uniforms.get(name)!;
    const loc = this.gl.getUniformLocation(bundle.program, name);
    bundle.uniforms.set(name, loc);
    return loc;
  }

  private unbindTextures(): void {
    const gl = this.gl;
    for (let i = 0; i < 4; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  private checkGlError(_passName: string): void {
    // Avoid synchronous gl.getError() flushes in the render loop
  }

  public canSubmitFrame(): boolean {
    const gl = this.gl;
    if (this.frameFence) {
      const status = gl.getSyncParameter(this.frameFence, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        return false;
      }
      gl.deleteSync(this.frameFence);
      this.frameFence = null;
      const gpuMs = Math.max(1, performance.now() - this.frameSubmitTime);
      this.smoothedFrameMs = this.smoothedFrameMs * 0.72 + Math.min(gpuMs, 1500) * 0.28;
      this.lastCompletedTime = performance.now();
    }
    // On software CPU renderers (e.g. SwiftShader), guarantee a brief idle window between
    // completed GPU frames so the browser compositor & UI events stay 100% responsive!
    if (this.isSoftwareRenderer && this.lastCompletedTime > 0) {
      if (performance.now() - this.lastCompletedTime < 75) {
        return false;
      }
    }
    return true;
  }

  public getLastStats(): RenderStats {
    return this.lastStats;
  }

  public render(state: RenderFrameState): RenderStats {
    const gl = this.gl;

    // Gentle adaptive dynamic resolution scaling when enabled on hardware GPUs
    if (this.settings.adaptiveResolution && state.frameIndex % 30 === 0 && state.frameIndex > 45) {
      if (this.smoothedFrameMs > 25 && this.dynamicScale > 0.45) {
        this.dynamicScale = Math.max(0.45, this.dynamicScale - 0.05);
        this.rebuildTargetsIfNeeded();
      } else if (this.smoothedFrameMs < 13 && this.dynamicScale < this.settings.renderScale) {
        this.dynamicScale = Math.min(this.settings.renderScale, this.dynamicScale + 0.04);
        this.rebuildTargetsIfNeeded();
      }
    }

    const idx = this.pingPong;
    const prev = 1 - idx;

    gl.bindVertexArray(this.quadVao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    // =========================================================================
    // PASS 1: REAL-TIME MULTI-BOUNCE RAY TRACING
    // =========================================================================
    this.unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtFbo[idx]);
    gl.viewport(0, 0, this.rtWidth, this.rtHeight);
    gl.useProgram(this.rtProg.program);

    const rt = this.rtProg;
    gl.uniform2f(this.uLoc(rt, 'uResolution'), this.rtWidth, this.rtHeight);
    gl.uniform1f(this.uLoc(rt, 'uTime'), state.time);
    gl.uniform1i(this.uLoc(rt, 'uFrameIndex'), state.frameIndex);

    gl.uniform3f(this.uLoc(rt, 'uCamPos'), state.camera.pos.x, state.camera.pos.y, state.camera.pos.z);
    gl.uniform3f(this.uLoc(rt, 'uCamForward'), state.camera.forward.x, state.camera.forward.y, state.camera.forward.z);
    gl.uniform3f(this.uLoc(rt, 'uCamRight'), state.camera.right.x, state.camera.right.y, state.camera.right.z);
    gl.uniform3f(this.uLoc(rt, 'uCamUp'), state.camera.up.x, state.camera.up.y, state.camera.up.z);
    gl.uniform1f(this.uLoc(rt, 'uTanHalfFov'), state.camera.tanHalfFov);
    gl.uniform1f(this.uLoc(rt, 'uAspect'), state.camera.aspect);

    gl.uniform1f(this.uLoc(rt, 'uCameraBlend'), state.cameraBlend);
    gl.uniform1i(this.uLoc(rt, 'uMaxBounces'), this.settings.maxBounces);
    gl.uniform1i(this.uLoc(rt, 'uVolumetrics'), this.settings.volumetrics ? 1 : 0);
    gl.uniform1i(this.uLoc(rt, 'uAtmosphere'), this.settings.atmosphere);
    gl.uniform1i(this.uLoc(rt, 'uDebugMode'), this.settings.debugMode);
    const qTier =
      this.isSoftwareRenderer || this.settings.quality === 'performance'
        ? 0
        : this.settings.quality === 'balanced'
        ? 1
        : 2;
    gl.uniform1i(this.uLoc(rt, 'uQualityTier'), qTier);
    gl.uniform1f(this.uLoc(rt, 'uTimeDilation'), state.timeDilation);

    gl.uniform3f(this.uLoc(rt, 'uPulseOrigin'), state.pulseOrigin.x, state.pulseOrigin.y, state.pulseOrigin.z);
    gl.uniform1f(this.uLoc(rt, 'uPulseRadius'), state.pulseRadius);
    gl.uniform1f(this.uLoc(rt, 'uPulseIntensity'), state.pulseIntensity);

    // Player pose & weapon animation state
    const p = state.player;
    const effectiveSwapDip = Math.max(p.swapFactor, state.cameraBlend * 1.65);
    gl.uniform3f(this.uLoc(rt, 'uPlayerPos'), p.pos.x, p.pos.y, p.pos.z);
    gl.uniform4f(this.uLoc(rt, 'uPlayerPose'), p.yaw, p.pitch, p.speed, p.gaitPhase);
    gl.uniform4f(this.uLoc(rt, 'uPlayerWeapon'), p.weaponId, p.recoil, p.adsFactor, effectiveSwapDip);
    gl.uniform4f(this.uLoc(rt, 'uPlayerFX'), p.weaponSpin, p.muzzleFlash, p.hpFrac, p.airborne);

    // Upload dynamic enemies
    const eCount = Math.min(state.enemies.length, MAX_ENEMIES);
    for (let i = 0; i < eCount; i++) {
      const e = state.enemies[i];
      const o = i * 4;
      this.enemyPosBuf[o] = e.pos.x;
      this.enemyPosBuf[o + 1] = e.pos.y;
      this.enemyPosBuf[o + 2] = e.pos.z;
      this.enemyPosBuf[o + 3] = e.active ? e.radius : 0;

      const packedTypeElem = (e.type & 3) | ((e.element & 3) << 2);
      const hitClamped = Math.min(0.95, Math.max(0, e.hitFlash));
      this.enemyMetaBuf[o] = packedTypeElem;
      this.enemyMetaBuf[o + 1] = e.yaw;
      this.enemyMetaBuf[o + 2] = e.hpFrac;
      this.enemyMetaBuf[o + 3] = hitClamped + (e.shieldActive ? 2.0 : 0.0);
    }
    gl.uniform1i(this.uLoc(rt, 'uEnemyCount'), eCount);
    if (eCount > 0) {
      gl.uniform4fv(this.uLoc(rt, 'uEnemyPosRad[0]'), this.enemyPosBuf);
      gl.uniform4fv(this.uLoc(rt, 'uEnemyMeta[0]'), this.enemyMetaBuf);
    }

    // Upload cipher monoliths
    const cCount = Math.min(state.ciphers.length, MAX_CIPHERS);
    for (let i = 0; i < cCount; i++) {
      const c = state.ciphers[i];
      const o = i * 4;
      this.cipherPosBuf[o] = c.pos.x;
      this.cipherPosBuf[o + 1] = c.pos.y;
      this.cipherPosBuf[o + 2] = c.pos.z;
      this.cipherPosBuf[o + 3] = c.element;
      this.cipherMetaBuf[o] = c.state;
      this.cipherMetaBuf[o + 1] = c.pulse;
      this.cipherMetaBuf[o + 2] = c.active ? 1 : 0;
      this.cipherMetaBuf[o + 3] = 0;
    }
    gl.uniform1i(this.uLoc(rt, 'uCipherCount'), cCount);
    if (cCount > 0) {
      gl.uniform4fv(this.uLoc(rt, 'uCipherPos[0]'), this.cipherPosBuf);
      gl.uniform4fv(this.uLoc(rt, 'uCipherMeta[0]'), this.cipherMetaBuf);
    }

    // Upload active energy beams & ricochet lasers
    const bCount = Math.min(state.beams.length, MAX_BEAMS);
    for (let i = 0; i < bCount; i++) {
      const b = state.beams[i];
      const o = i * 4;
      this.beamStartBuf[o] = b.start.x;
      this.beamStartBuf[o + 1] = b.start.y;
      this.beamStartBuf[o + 2] = b.start.z;
      this.beamStartBuf[o + 3] = b.radius;
      this.beamEndBuf[o] = b.end.x;
      this.beamEndBuf[o + 1] = b.end.y;
      this.beamEndBuf[o + 2] = b.end.z;
      this.beamEndBuf[o + 3] = b.intensity;
      this.beamColorBuf[o] = b.color.x;
      this.beamColorBuf[o + 1] = b.color.y;
      this.beamColorBuf[o + 2] = b.color.z;
      this.beamColorBuf[o + 3] = b.active ? 1 : 0;
    }
    gl.uniform1i(this.uLoc(rt, 'uBeamCount'), bCount);
    if (bCount > 0) {
      gl.uniform4fv(this.uLoc(rt, 'uBeamStart[0]'), this.beamStartBuf);
      gl.uniform4fv(this.uLoc(rt, 'uBeamEnd[0]'), this.beamEndBuf);
      gl.uniform4fv(this.uLoc(rt, 'uBeamColor[0]'), this.beamColorBuf);
    }

    // Upload active glowing orbs & magic projectiles
    const oCount = Math.min(state.orbs.length, MAX_ORBS);
    for (let i = 0; i < oCount; i++) {
      const orb = state.orbs[i];
      const o = i * 4;
      this.orbPosBuf[o] = orb.pos.x;
      this.orbPosBuf[o + 1] = orb.pos.y;
      this.orbPosBuf[o + 2] = orb.pos.z;
      this.orbPosBuf[o + 3] = orb.active ? orb.radius : 0;
      this.orbColorBuf[o] = orb.color.x;
      this.orbColorBuf[o + 1] = orb.color.y;
      this.orbColorBuf[o + 2] = orb.color.z;
      this.orbColorBuf[o + 3] = orb.active ? orb.intensity : 0;
    }
    gl.uniform1i(this.uLoc(rt, 'uOrbCount'), oCount);
    if (oCount > 0) {
      gl.uniform4fv(this.uLoc(rt, 'uOrbPos[0]'), this.orbPosBuf);
      gl.uniform4fv(this.uLoc(rt, 'uOrbColor[0]'), this.orbColorBuf);
    }

    // Upload dynamic point lights (real-time spell GI!)
    const lCount = Math.min(state.lights.length, MAX_LIGHTS);
    for (let i = 0; i < lCount; i++) {
      const l = state.lights[i];
      const o = i * 4;
      this.lightPosBuf[o] = l.pos.x;
      this.lightPosBuf[o + 1] = l.pos.y;
      this.lightPosBuf[o + 2] = l.pos.z;
      this.lightPosBuf[o + 3] = l.radius;
      this.lightColorBuf[o] = l.color.x;
      this.lightColorBuf[o + 1] = l.color.y;
      this.lightColorBuf[o + 2] = l.color.z;
      this.lightColorBuf[o + 3] = l.intensity;
    }
    gl.uniform1i(this.uLoc(rt, 'uLightCount'), lCount);
    if (lCount > 0) {
      gl.uniform4fv(this.uLoc(rt, 'uLightPos[0]'), this.lightPosBuf);
      gl.uniform4fv(this.uLoc(rt, 'uLightColor[0]'), this.lightColorBuf);
    }

    // Deployable Cryo Prism Wall
    const pw = state.prismWall;
    gl.uniform4f(this.uLoc(rt, 'uPrismWallPos'), pw.pos.x, pw.pos.y, pw.pos.z, pw.active ? 1 : 0);
    gl.uniform4f(
      this.uLoc(rt, 'uPrismWallDir'),
      pw.normal.x,
      pw.normal.y,
      pw.normal.z,
      pw.maxTime > 0 ? pw.remainingTime / pw.maxTime : 0
    );

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.checkGlError('Pass1_Raytrace');

    // =========================================================================
    // PASS 2: TEMPORAL REPROJECTION & VARIANCE-CLAMPED RT DENOISER
    // =========================================================================
    this.unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.histFbo[idx]);
    gl.viewport(0, 0, this.rtWidth, this.rtHeight);
    gl.useProgram(this.temporalProg.program);

    const tp = this.temporalProg;
    this.bindTex(0, this.rtColorTex[idx]!);
    this.bindTex(1, this.rtNormalTex[idx]!);
    this.bindTex(2, this.histColorTex[prev]!);
    this.bindTex(3, this.rtNormalTex[prev]!);
    gl.uniform1i(this.uLoc(tp, 'uCurrentColor'), 0);
    gl.uniform1i(this.uLoc(tp, 'uCurrentNormal'), 1);
    gl.uniform1i(this.uLoc(tp, 'uHistoryColor'), 2);
    gl.uniform1i(this.uLoc(tp, 'uHistoryNormal'), 3);
    gl.uniform2f(this.uLoc(tp, 'uTexelSize'), 1 / this.rtWidth, 1 / this.rtHeight);
    gl.uniform1i(this.uLoc(tp, 'uResetHistory'), !this.historyValid || state.cutReset ? 1 : 0);
    gl.uniform1i(this.uLoc(tp, 'uEnabled'), this.settings.temporalDenoiser && this.settings.debugMode === 0 ? 1 : 0);

    gl.uniform3f(this.uLoc(tp, 'uCamPos'), state.camera.pos.x, state.camera.pos.y, state.camera.pos.z);
    gl.uniform3f(this.uLoc(tp, 'uCamForward'), state.camera.forward.x, state.camera.forward.y, state.camera.forward.z);
    gl.uniform3f(this.uLoc(tp, 'uCamRight'), state.camera.right.x, state.camera.right.y, state.camera.right.z);
    gl.uniform3f(this.uLoc(tp, 'uCamUp'), state.camera.up.x, state.camera.up.y, state.camera.up.z);
    gl.uniform1f(this.uLoc(tp, 'uTanHalfFov'), state.camera.tanHalfFov);
    gl.uniform1f(this.uLoc(tp, 'uAspect'), state.camera.aspect);

    gl.uniform3f(this.uLoc(tp, 'uPrevCamPos'), state.prevCamera.pos.x, state.prevCamera.pos.y, state.prevCamera.pos.z);
    gl.uniform3f(this.uLoc(tp, 'uPrevCamForward'), state.prevCamera.forward.x, state.prevCamera.forward.y, state.prevCamera.forward.z);
    gl.uniform3f(this.uLoc(tp, 'uPrevCamRight'), state.prevCamera.right.x, state.prevCamera.right.y, state.prevCamera.right.z);
    gl.uniform3f(this.uLoc(tp, 'uPrevCamUp'), state.prevCamera.up.x, state.prevCamera.up.y, state.prevCamera.up.z);
    gl.uniform1f(this.uLoc(tp, 'uPrevTanHalfFov'), state.prevCamera.tanHalfFov);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.checkGlError('Pass2_Temporal');
    this.historyValid = true;

    // =========================================================================
    // PASS 3: EDGE-STOPPING BILATERAL SPATIAL DENOISER
    // =========================================================================
    let hdrSourceTex = this.histColorTex[idx]!;
    if (this.settings.spatialDenoiser && this.settings.debugMode === 0) {
      this.unbindTextures();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.denoiseFbo);
      gl.viewport(0, 0, this.rtWidth, this.rtHeight);
      gl.useProgram(this.denoiseProg.program);

      const dn = this.denoiseProg;
      this.bindTex(0, this.histColorTex[idx]!);
      this.bindTex(1, this.rtNormalTex[idx]!);
      gl.uniform1i(this.uLoc(dn, 'uColorTex'), 0);
      gl.uniform1i(this.uLoc(dn, 'uNormalIdTex'), 1);
      gl.uniform2f(this.uLoc(dn, 'uTexelSize'), 1 / this.rtWidth, 1 / this.rtHeight);
      gl.uniform1f(this.uLoc(dn, 'uStepScale'), 1.25);
      gl.uniform1i(this.uLoc(dn, 'uEnabled'), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.checkGlError('Pass3_Denoise');
      hdrSourceTex = this.denoiseTex!;
    }

    // =========================================================================
    // PASS 4: PHYSICALLY-BASED HDR BLOOM (EXTRACT + SEPARABLE GAUSSIAN)
    // =========================================================================
    this.unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
    gl.viewport(0, 0, this.bloomWidth, this.bloomHeight);
    gl.useProgram(this.bloomExtractProg.program);
    this.bindTex(0, hdrSourceTex);
    gl.uniform1i(this.uLoc(this.bloomExtractProg, 'uSceneTex'), 0);
    gl.uniform1f(this.uLoc(this.bloomExtractProg, 'uThreshold'), 1.65);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Horizontal blur
    this.unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB);
    gl.useProgram(this.bloomBlurProg.program);
    this.bindTex(0, this.bloomTexA!);
    gl.uniform1i(this.uLoc(this.bloomBlurProg, 'uInputTex'), 0);
    gl.uniform2f(this.uLoc(this.bloomBlurProg, 'uDirection'), 1 / this.bloomWidth, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Vertical blur
    this.unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
    this.bindTex(0, this.bloomTexB!);
    gl.uniform2f(this.uLoc(this.bloomBlurProg, 'uDirection'), 0, 1 / this.bloomHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.checkGlError('Pass4_Bloom');

    // =========================================================================
    // PASS 5: ACES FILMIC COMPOSITE TO FULL-RESOLUTION DISPLAY CANVAS
    // =========================================================================
    this.unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.compositeProg.program);

    const cp = this.compositeProg;
    this.bindTex(0, hdrSourceTex);
    this.bindTex(1, this.bloomTexA!);
    gl.uniform1i(this.uLoc(cp, 'uSceneTex'), 0);
    gl.uniform1i(this.uLoc(cp, 'uBloomTex'), 1);
    gl.uniform1f(this.uLoc(cp, 'uBloomIntensity'), this.settings.debugMode === 0 ? this.settings.bloomIntensity : 0.0);
    gl.uniform1f(this.uLoc(cp, 'uTime'), state.time);
    gl.uniform1f(this.uLoc(cp, 'uTimeDilation'), state.timeDilation);
    gl.uniform1f(this.uLoc(cp, 'uDamageFlash'), state.damageFlash);
    gl.uniform1f(this.uLoc(cp, 'uSurgeFlash'), state.surgeFlash);
    gl.uniform1f(this.uLoc(cp, 'uDashFactor'), p.dashFactor);
    gl.uniform1i(this.uLoc(cp, 'uDebugMode'), this.settings.debugMode);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.checkGlError('Pass5_Composite');

    // Place a GPU completion fence so at most 1 frame is ever in flight!
    if (this.frameFence) {
      gl.deleteSync(this.frameFence);
    }
    this.frameSubmitTime = performance.now();
    this.frameFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();

    this.pingPong = prev;

    const fps = 1000 / Math.max(this.smoothedFrameMs, 1);
    const raysPerPixel = 1 + 1 + 2 + this.settings.maxBounces * 1.15 + (this.settings.volumetrics ? 1.5 : 0);
    const raysPerSecondM = (this.rtWidth * this.rtHeight * raysPerPixel * fps) / 1e6;

    this.lastStats = {
      fps,
      frameMs: this.smoothedFrameMs,
      renderWidth: this.rtWidth,
      renderHeight: this.rtHeight,
      raysPerSecondM,
      rendererName: this.rendererName,
      isSoftwareRenderer: this.isSoftwareRenderer,
      floatBufferSupported: this.useFloatBuffers,
    };
    return this.lastStats;
  }

  private bindTex(unit: number, tex: WebGLTexture): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  public dispose(): void {
    const gl = this.gl;
    if (this.frameFence) {
      gl.deleteSync(this.frameFence);
      this.frameFence = null;
    }
    this.disposeFramebuffers();
    gl.deleteProgram(this.rtProg.program);
    gl.deleteProgram(this.temporalProg.program);
    gl.deleteProgram(this.denoiseProg.program);
    gl.deleteProgram(this.bloomExtractProg.program);
    gl.deleteProgram(this.bloomBlurProg.program);
    gl.deleteProgram(this.compositeProg.program);
    gl.deleteBuffer(this.quadVbo);
    gl.deleteVertexArray(this.quadVao);
  }
}
