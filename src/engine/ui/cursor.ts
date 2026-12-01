/**
 * A CSS cursor (`url(...) x y, auto`) from an image, scaled up in hard pixels
 * by `scale`, with its hotspot at (hx, hy) in image pixels.
 */
export function imageCursorCss(
  image: HTMLCanvasElement,
  hx: number,
  hy: number,
  scale = 1
): string {
  const out = document.createElement('canvas');
  out.width = Math.round(image.width * scale);
  out.height = Math.round(image.height * scale);
  const ctx = out.getContext('2d');
  if (!ctx) return 'auto';
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, out.width, out.height);
  return `url(${out.toDataURL()}) ${Math.round(hx * scale)} ${Math.round(hy * scale)}, auto`;
}

/** The largest cursor browsers show without falling back, per side. */
export const MAX_CURSOR = 128;

/** Cursor scale for a stage scale, capped so an image `size` pixels wide stays within {@link MAX_CURSOR}. */
export const cursorScale = (scale: number, size: number) =>
  Math.max(1, Math.min(scale, MAX_CURSOR / size));
