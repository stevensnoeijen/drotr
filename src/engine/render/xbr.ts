/**
 * Edge-directed upscaling of pixel art (xBR, level 1), shared by the Pixi
 * filter and the offscreen upscaler. It looks at the neighbourhood of an art
 * pixel and, where a diagonal edge crosses one of its corners, paints that
 * corner with the colour beyond the edge; everything else stays as
 * nearest-neighbour scaling draws it.
 *
 * The GLSL below needs `vec4 art(vec2 cell)` defined before it: the colour of
 * the art pixel at integer position `cell`, premultiplied by its alpha.
 */
export const XBR_GLSL = `
float xbrDist(vec4 a, vec4 b) {
  vec4 d = a - b;
  float y = dot(d.rgb, vec3(0.299, 0.587, 0.114));
  float u = dot(d.rgb, vec3(-0.169, -0.331, 0.5));
  float v = dot(d.rgb, vec3(0.5, -0.419, -0.081));
  return abs(y) * 0.48 + abs(u) * 0.07 + abs(v) * 0.06 + abs(d.a) * 0.5;
}

/* The colour at art position p; size is one output pixel in art pixels. */
vec4 xbr(vec2 p, float size) {
  vec2 n = floor(p);
  vec2 f = p - n - 0.5;
  vec2 s = vec2(f.x < 0.0 ? -1.0 : 1.0, f.y < 0.0 ? -1.0 : 1.0);
  /* Neighbours, mirrored so the corner in question is always towards +x, +y. */
  #define PX(i, j) art(n + vec2(float(i), float(j)) * s)
  vec4 e = PX(0, 0);
  vec4 fr = PX(1, 0);
  vec4 h = PX(0, 1);
  if (xbrDist(e, fr) < 0.01 || xbrDist(e, h) < 0.01) return e;
  vec4 i = PX(1, 1);
  vec4 b = PX(0, -1);
  vec4 d = PX(-1, 0);
  /*
   * A one-pixel checkerboard, such as a dithered shadow, is a shade and not an
   * edge: its pixels stay square. Seen from the lit pixels all four sides are
   * the shade's colour; seen from the shade's own all the diagonals are.
   */
  if (xbrDist(fr, h) < 0.01 && xbrDist(fr, b) < 0.01 && xbrDist(fr, d) < 0.01) return e;
  if (xbrDist(e, i) < 0.01 && xbrDist(e, PX(1, -1)) < 0.01 && xbrDist(e, PX(-1, 1)) < 0.01) return e;
  float along = xbrDist(e, PX(1, -1)) + xbrDist(e, PX(-1, 1))
    + xbrDist(i, PX(2, 0)) + xbrDist(i, PX(0, 2)) + 4.0 * xbrDist(h, fr);
  float across = xbrDist(h, d) + xbrDist(h, PX(1, 2))
    + xbrDist(fr, PX(2, 1)) + xbrDist(fr, b) + 4.0 * xbrDist(e, i);
  #undef PX
  if (along >= across) return e;
  vec4 other = xbrDist(e, fr) <= xbrDist(e, h) ? fr : h;
  float t = smoothstep(0.5 - size * 0.7, 0.5 + size * 0.7, abs(f.x) + abs(f.y));
  return mix(e, other, t);
}
`;
