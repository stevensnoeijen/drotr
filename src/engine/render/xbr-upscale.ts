import { XBR_GLSL } from './xbr';

const vertex = `#version 300 es
in vec2 aPosition;
uniform vec2 uSize;
out vec2 vArt;
void main() {
  vArt = vec2(aPosition.x, 1.0 - aPosition.y) * uSize;
  gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 vArt;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform float uFactor;

vec4 art(vec2 cell) {
  ivec2 last = textureSize(uTexture, 0) - 1;
  return texelFetch(uTexture, clamp(ivec2(cell), ivec2(0), last), 0);
}
${XBR_GLSL}
void main() {
  finalColor = xbr(vArt, 1.0 / uFactor);
}`;

/** The largest factor art is redrawn at; beyond it the browser scales the rest. */
export const MAX_FACTOR = 4;

/** The whole factor to redraw art at for a display showing each art pixel over `devicePixels`. */
export const upscaleFactor = (devicePixels: number): number =>
  Math.max(1, Math.min(MAX_FACTOR, Math.ceil(devicePixels - 0.01)));

type Scaler = (source: HTMLCanvasElement, factor: number) => HTMLCanvasElement;

function createScaler(): Scaler | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    gl.STATIC_DRAW
  );
  const position = gl.getAttribLocation(program, 'aPosition');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const size = gl.getUniformLocation(program, 'uSize');
  const scale = gl.getUniformLocation(program, 'uFactor');
  return (source, factor) => {
    canvas.width = source.width * factor;
    canvas.height = source.height * factor;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform2f(size, source.width, source.height);
    gl.uniform1f(scale, factor);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Copied out, as the next call draws over this canvas.
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    out.getContext('2d')!.drawImage(canvas, 0, 0);
    return out;
  };
}

let scaler: Scaler | null | undefined;
const cache = new WeakMap<HTMLCanvasElement, Map<number, HTMLCanvasElement>>();

/**
 * `source` redrawn `factor` times as large with smoothed edges, kept for the
 * next call (so `source` must not be drawn on again). Without WebGL it is
 * `source` itself.
 */
export function xbrUpscale(
  source: HTMLCanvasElement,
  factor: number
): HTMLCanvasElement {
  if (factor <= 1 || !source.width || !source.height) return source;
  if (scaler === undefined) scaler = createScaler();
  if (!scaler) return source;
  let byFactor = cache.get(source);
  if (!byFactor) cache.set(source, (byFactor = new Map()));
  let out = byFactor.get(factor);
  if (!out) byFactor.set(factor, (out = scaler(source, factor)));
  return out;
}
