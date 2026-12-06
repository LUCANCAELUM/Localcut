import { aspectRatioOf, Look, Motion, Project } from './model';

type Mat3 = [number, number, number, number, number, number, number, number, number];

const ID_MAT: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function diag(r: number, g: number, b: number): Mat3 {
  return [r, 0, 0, 0, g, 0, 0, 0, b];
}

function hueMatrix(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213,
    0.715 - c * 0.715 - s * 0.715,
    0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143,
    0.715 + c * 0.285 + s * 0.140,
    0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 + s * 0.715,
    0.072 + c * 0.928 + s * 0.072,
  ];
}

interface ColorParams {
  matrix: Mat3;
  invert: boolean;
  extraContrast: number;
}

function getLookParams(look: Look, tSec: number): ColorParams {
  switch (look) {
    case Look.NONE:
      return { matrix: ID_MAT, invert: false, extraContrast: 0 };
    case Look.BW:
      return {
        matrix: [
          0.2126, 0.7152, 0.0722,
          0.2126, 0.7152, 0.0722,
          0.2126, 0.7152, 0.0722,
        ],
        invert: false,
        extraContrast: 0.25,
      };
    case Look.INVERT:
      return { matrix: ID_MAT, invert: true, extraContrast: 0 };
    case Look.SEPIA:
      return {
        matrix: [
          0.393, 0.769, 0.189,
          0.349, 0.686, 0.168,
          0.272, 0.534, 0.131,
        ],
        invert: false,
        extraContrast: 0,
      };
    case Look.WARM:
      return { matrix: diag(1.12, 1.02, 0.85), invert: false, extraContrast: 0 };
    case Look.COOL:
      return { matrix: diag(0.88, 1.0, 1.14), invert: false, extraContrast: 0 };
    case Look.TEAL:
      return {
        matrix: [
          1.12, 0, -0.05,
          -0.02, 1, 0.02,
          -0.08, 0.08, 1.1,
        ],
        invert: false,
        extraContrast: 0.12,
      };
    case Look.VINTAGE:
      return {
        matrix: [
          0.75, 0.45, 0.1,
          0.2, 0.75, 0.1,
          0.15, 0.3, 0.6,
        ],
        invert: false,
        extraContrast: -0.1,
      };
    case Look.RAINBOW:
      return { matrix: hueMatrix(tSec * 1.6), invert: false, extraContrast: 0 };
    case Look.PULSE: {
      const k = 1 + 0.4 * Math.exp(-6 * ((tSec * 2) % 1));
      return { matrix: diag(k, k, k), invert: false, extraContrast: 0 };
    }
    case Look.GLITCH: {
      const active = (tSec % 1.3) < 0.12;
      return {
        matrix: active ? [0, 0, 1, 0, 1, 0, 1, 0, 0] : ID_MAT,
        invert: false,
        extraContrast: 0,
      };
    }
  }
}

export interface MotionTransform {
  scaleX: number;
  scaleY: number;
  translateXRatio: number;
  translateYRatio: number;
}

export function getMotionTransform(motion: Motion, tSec: number): MotionTransform {
  switch (motion) {
    case Motion.NONE:
      return { scaleX: 1, scaleY: 1, translateXRatio: 0, translateYRatio: 0 };
    case Motion.BREATHE: {
      const s = 1 + 0.12 * (0.5 - 0.5 * Math.cos(tSec * 1.2));
      return { scaleX: s, scaleY: s, translateXRatio: 0, translateYRatio: 0 };
    }
    case Motion.PUNCH: {
      const s = 1 + 0.14 * Math.exp(-7 * ((tSec * 2) % 1));
      return { scaleX: s, scaleY: s, translateXRatio: 0, translateYRatio: 0 };
    }
    case Motion.SHAKE:
      return {
        scaleX: 1.08,
        scaleY: 1.08,
        translateXRatio: 0.025 * Math.sin(tSec * 41) * 0.5,
        translateYRatio: -0.025 * Math.sin(tSec * 57) * 0.5,
      };
    case Motion.DRIFT:
      return {
        scaleX: 1.2,
        scaleY: 1.2,
        translateXRatio: 0.12 * Math.sin(tSec * 0.7) * 0.5,
        translateYRatio: -0.04 * Math.cos(tSec * 0.5) * 0.5,
      };
    case Motion.DOLLY: {
      const s = Math.min(1 + 0.05 * tSec, 1.6);
      return { scaleX: s, scaleY: s, translateXRatio: 0, translateYRatio: 0 };
    }
    case Motion.MIRROR:
      return { scaleX: -1, scaleY: 1, translateXRatio: 0, translateYRatio: 0 };
  }
}

export function computeOutputSize(
  srcWidth: number,
  srcHeight: number,
  project: Project,
  maxPreviewHeight = 0
): { width: number; height: number } {
  const safeW = Math.max(srcWidth || 1280, 2);
  const safeH = Math.max(srcHeight || 720, 2);
  const rotated = project.rotation === 90 || project.rotation === 270;
  const effW = rotated ? safeH : safeW;
  const effH = rotated ? safeW : safeH;
  const targetRatio = aspectRatioOf(project.aspect) ?? effW / effH;

  let outH = project.height > 0 ? project.height : effH;
  if (maxPreviewHeight > 0 && outH > maxPreviewHeight) {
    outH = maxPreviewHeight;
  }
  const outW = Math.max(2, Math.round((outH * targetRatio) / 2) * 2);
  const evenH = Math.max(2, Math.round(outH / 2) * 2);
  return { width: outW, height: evenH };
}

class WebGLColorProcessor {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private uMatrix: WebGLUniformLocation | null = null;
  private uInvert: WebGLUniformLocation | null = null;
  private uBrightness: WebGLUniformLocation | null = null;
  private uContrast: WebGLUniformLocation | null = null;
  private uSaturation: WebGLUniformLocation | null = null;
  private uTemp: WebGLUniformLocation | null = null;
  private uFade: WebGLUniformLocation | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    this.gl = gl;
    if (!gl) return;

    const vsSrc = `
      attribute vec2 aPos;
      attribute vec2 aUv;
      varying vec2 vUv;
      void main() {
        vUv = aUv;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;
    const fsSrc = `
      precision mediump float;
      varying vec2 vUv;
      uniform sampler2D uTex;
      uniform mat3 uMatrix;
      uniform float uInvert;
      uniform float uBrightness;
      uniform float uContrast;
      uniform float uSaturation;
      uniform float uTemp;
      uniform float uFade;

      void main() {
        vec4 tex = texture2D(uTex, vUv);
        vec3 c = tex.rgb;
        if (uInvert > 0.5) {
          c = 1.0 - c;
        }
        c = uMatrix * c;
        c += vec3(uBrightness);
        c = (c - 0.5) * (1.0 + uContrast) + 0.5;
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(luma), c, 1.0 + uSaturation);
        c.r *= (1.0 + 0.25 * uTemp);
        c.b *= (1.0 - 0.25 * uTemp);
        c *= uFade;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }
    `;

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      this.gl = null;
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      this.gl = null;
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      this.gl = null;
      return;
    }

    this.program = prog;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -1, -1, 0, 1,
        1, -1, 1, 1,
        -1, 1, 0, 0,
        1, 1, 1, 0,
      ]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'aPos');
    const aUv = gl.getAttribLocation(prog, 'aUv');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.texture = tex;

    this.uMatrix = gl.getUniformLocation(prog, 'uMatrix');
    this.uInvert = gl.getUniformLocation(prog, 'uInvert');
    this.uBrightness = gl.getUniformLocation(prog, 'uBrightness');
    this.uContrast = gl.getUniformLocation(prog, 'uContrast');
    this.uSaturation = gl.getUniformLocation(prog, 'uSaturation');
    this.uTemp = gl.getUniformLocation(prog, 'uTemp');
    this.uFade = gl.getUniformLocation(prog, 'uFade');
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  get available(): boolean {
    return this.gl !== null && this.program !== null && this.texture !== null;
  }

  process(
    video: HTMLVideoElement,
    project: Project,
    tSec: number,
    totalSec: number
  ): HTMLCanvasElement | null {
    const gl = this.gl;
    if (!gl || !this.program || !this.texture) return null;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    if (this.canvas.width !== vw || this.canvas.height !== vh) {
      this.canvas.width = vw;
      this.canvas.height = vh;
    }
    gl.viewport(0, 0, vw, vh);
    gl.useProgram(this.program);

    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

    const look = getLookParams(project.look, tSec);
    // GLSL mat3 is column-major, so transpose row-major Mat3
    const m = look.matrix;
    const colMajor = new Float32Array([
      m[0], m[3], m[6],
      m[1], m[4], m[7],
      m[2], m[5], m[8],
    ]);
    gl.uniformMatrix3fv(this.uMatrix, false, colMajor);
    gl.uniform1f(this.uInvert, look.invert ? 1 : 0);
    gl.uniform1f(this.uBrightness, project.brightness);
    gl.uniform1f(this.uContrast, project.contrast + look.extraContrast);
    gl.uniform1f(this.uSaturation, project.saturation);
    gl.uniform1f(this.uTemp, project.temperature);

    let fadeK = 1;
    if (project.fade && totalSec > 0) {
      fadeK = Math.max(0, Math.min(1, Math.min(tSec / 0.6, (totalSec - tSec) / 0.6)));
    }
    gl.uniform1f(this.uFade, fadeK);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }
}

export class FxRenderer {
  private glProc: WebGLColorProcessor | null = null;

  private getGl(): WebGLColorProcessor {
    if (!this.glProc) {
      this.glProc = new WebGLColorProcessor();
    }
    return this.glProc;
  }

  renderFrame(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    project: Project,
    tSec: number,
    totalSec: number
  ): void {
    const outW = ctx.canvas.width;
    const outH = ctx.canvas.height;

    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, outW, outH);

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw > 0 && vh > 0) {
      const gl = this.getGl();
      const gradedCanvas = gl.available ? gl.process(video, project, tSec, totalSec) : null;
      const source: CanvasImageSource = gradedCanvas ?? video;

      const rotated = project.rotation === 90 || project.rotation === 270;
      const effW = rotated ? vh : vw;
      const effH = rotated ? vw : vh;

      const scaleX = outW / effW;
      const scaleY = outH / effH;
      const baseScale = project.fill ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);

      const motion = getMotionTransform(project.motion, tSec);

      ctx.save();
      ctx.translate(outW / 2, outH / 2);
      ctx.translate(motion.translateXRatio * outW, motion.translateYRatio * outH);
      ctx.scale(motion.scaleX, motion.scaleY);
      ctx.rotate((project.rotation * Math.PI) / 180);
      ctx.scale(baseScale, baseScale);

      if (!gradedCanvas) {
        ctx.filter = this.fallbackCssFilter(project, tSec);
      }

      ctx.drawImage(source, -vw / 2, -vh / 2, vw, vh);
      ctx.restore();

      if (!gradedCanvas && project.fade && totalSec > 0) {
        const fadeK = Math.max(0, Math.min(1, Math.min(tSec / 0.6, (totalSec - tSec) / 0.6)));
        if (fadeK < 1) {
          ctx.fillStyle = `rgba(0, 0, 0, ${1 - fadeK})`;
          ctx.fillRect(0, 0, outW, outH);
        }
      }
    }

    this.drawOverlays(ctx, project, outW, outH);
    ctx.restore();
  }

  private fallbackCssFilter(project: Project, tSec: number): string {
    const filters: string[] = [];
    switch (project.look) {
      case Look.BW:
        filters.push('grayscale(1)', 'contrast(1.25)');
        break;
      case Look.INVERT:
        filters.push('invert(1)');
        break;
      case Look.SEPIA:
        filters.push('sepia(1)');
        break;
      case Look.WARM:
        filters.push('sepia(0.25)', 'saturate(1.2)');
        break;
      case Look.COOL:
        filters.push('hue-rotate(15deg)', 'saturate(0.9)');
        break;
      case Look.TEAL:
        filters.push('contrast(1.12)', 'saturate(1.15)');
        break;
      case Look.VINTAGE:
        filters.push('sepia(0.35)', 'contrast(0.9)');
        break;
      case Look.RAINBOW:
        filters.push(`hue-rotate(${Math.round((tSec * 1.6 * 180) / Math.PI)}deg)`);
        break;
      case Look.PULSE: {
        const k = 1 + 0.4 * Math.exp(-6 * ((tSec * 2) % 1));
        filters.push(`brightness(${k.toFixed(2)})`);
        break;
      }
      case Look.GLITCH:
        if ((tSec % 1.3) < 0.12) filters.push('hue-rotate(180deg)');
        break;
      default:
        break;
    }
    if (project.brightness !== 0) {
      filters.push(`brightness(${(1 + project.brightness).toFixed(2)})`);
    }
    if (project.contrast !== 0) {
      filters.push(`contrast(${(1 + project.contrast).toFixed(2)})`);
    }
    if (project.saturation !== 0) {
      filters.push(`saturate(${Math.max(0, 1 + project.saturation).toFixed(2)})`);
    }
    return filters.length > 0 ? filters.join(' ') : 'none';
  }

  private drawOverlays(
    ctx: CanvasRenderingContext2D,
    project: Project,
    outW: number,
    outH: number
  ): void {
    const refScale = Math.min(outW, outH) / 720;

    if (project.text.trim().length > 0) {
      const px = (project.textX * 0.5 + 0.5) * outW;
      const py = (-project.textY * 0.5 + 0.5) * outH;
      const fontSize = Math.max(12, Math.round(42 * project.textScale * refScale));
      ctx.save();
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const lines = project.text.split('\n');
      const lineHeight = fontSize * 1.25;
      const maxLineW = Math.max(...lines.map((line) => ctx.measureText(line).width));
      const boxW = maxLineW + fontSize * 0.7;
      const boxH = lines.length * lineHeight + fontSize * 0.3;

      if (project.textBg) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        const rx = px - boxW / 2;
        const ry = py - boxH / 2;
        const r = Math.min(12 * refScale, boxH / 4);
        ctx.beginPath();
        ctx.roundRect(rx, ry, boxW, boxH, r);
        ctx.fill();
      } else {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
        ctx.shadowBlur = Math.max(4, fontSize * 0.16);
      }

      ctx.fillStyle = project.textColor;
      const startY = py - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, px, startY + idx * lineHeight);
      });
      ctx.restore();
    }

    if (project.emoji.trim().length > 0) {
      const px = (project.emojiX * 0.5 + 0.5) * outW;
      const py = (-project.emojiY * 0.5 + 0.5) * outH;
      const fontSize = Math.max(16, Math.round(120 * project.emojiScale * refScale));
      ctx.save();
      ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(project.emoji, px, py);
      ctx.restore();
    }
  }
}
