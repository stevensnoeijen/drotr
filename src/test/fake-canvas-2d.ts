/**
 * A stand-in 2D canvas context for tests that build Pixi text (jsdom has no
 * canvas): it measures text as 6 px per character and draws nothing.
 * Returns a function that restores the jsdom behaviour.
 */
export function fakeCanvas2d(): () => void {
  const proto = HTMLCanvasElement.prototype;
  const original = proto.getContext;
  const ctx = (canvas: HTMLCanvasElement) =>
    new Proxy(
      {
        canvas,
        font: '10px serif',
        measureText: (t: string) => ({
          width: t.length * 6,
          actualBoundingBoxAscent: 8,
          actualBoundingBoxDescent: 2,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: t.length * 6,
          fontBoundingBoxAscent: 8,
          fontBoundingBoxDescent: 2,
        }),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(Math.max(1, w * h) * 4),
          width: w,
          height: h,
        }),
        createLinearGradient: () => ({ addColorStop() {} }),
        createPattern: () => ({}),
      } as Record<string | symbol, unknown>,
      {
        // Any drawing call is a no-op; settable state just sticks.
        get: (target, key) => (key in target ? target[key] : () => undefined),
        set: (target, key, value) => {
          target[key] = value;
          return true;
        },
      }
    );
  const g = globalThis as { CanvasRenderingContext2D?: unknown };
  const hadClass = 'CanvasRenderingContext2D' in g;
  // Pixi checks the class for feature support.
  if (!hadClass) g.CanvasRenderingContext2D = class {};
  proto.getContext = function (this: HTMLCanvasElement, id: string) {
    return id === '2d' ? ctx(this) : null;
  } as typeof proto.getContext;
  return () => {
    proto.getContext = original;
    if (!hadClass) delete g.CanvasRenderingContext2D;
  };
}
