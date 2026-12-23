import { defaultFilterVert, Filter, GlProgram, UniformGroup } from 'pixi.js';

import { XBR_GLSL } from './xbr';

/*
 * The filter's input is the art already scaled up by nearest-neighbour, so an
 * art pixel is a block of `uScale` screen pixels on a grid starting at
 * `uOrigin`; one sample inside each block reads it.
 */
const fragment = `
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform vec4 uInputClamp;
uniform vec2 uOrigin;
uniform float uScale;
uniform float uResolution;

vec4 art(vec2 cell) {
  vec2 screen = uOrigin + (cell + 0.5) * uScale - uOutputFrame.xy;
  vec2 snapped = (floor(screen * uResolution) + 0.5) / uResolution;
  return texture(uTexture, clamp(snapped * uInputSize.zw, uInputClamp.xy, uInputClamp.zw));
}
${XBR_GLSL}
void main() {
  float devicePerArt = uScale * uResolution;
  if (devicePerArt <= 1.0) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }
  vec2 screen = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
  finalColor = xbr((screen - uOrigin) / uScale, 1.0 / devicePerArt);
}
`;

export interface XbrFilter {
  readonly filter: Filter;
  /**
   * Where the art lies on screen, in the renderer's logical pixels: the
   * position of an art pixel's corner and the size of one art pixel.
   * `resolution` is the renderer's device pixels per logical pixel.
   */
  place(x: number, y: number, scale: number, resolution: number): void;
}

/** An upscaling filter for a container of pixel art drawn at one scale. */
export function createXbrFilter(): XbrFilter {
  const uniforms = new UniformGroup({
    uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' },
    uScale: { value: 1, type: 'f32' },
    uResolution: { value: 1, type: 'f32' },
  });
  const filter = new Filter({
    glProgram: GlProgram.from({
      vertex: defaultFilterVert,
      fragment,
      name: 'xbr-filter',
    }),
    resources: { xbrUniforms: uniforms },
    resolution: 'inherit',
  });
  return {
    filter,
    place(x, y, scale, resolution) {
      uniforms.uniforms.uOrigin[0] = x;
      uniforms.uniforms.uOrigin[1] = y;
      uniforms.uniforms.uScale = scale;
      uniforms.uniforms.uResolution = resolution;
    },
  };
}
