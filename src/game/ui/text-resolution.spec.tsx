import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { TextResolutionContext } from './enhanced-graphics';
import { drawText, TEXT_STROKE, Txt } from './text';

describe('text resolution', () => {
  it('is drawn at the display resolution, in the same space on screen', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const canvasAt = async (resolution: number) => {
      await act(async () =>
        root.render(
          <TextResolutionContext.Provider value={resolution}>
            <Txt w={100}>Week 1</Txt>
          </TextResolutionContext.Provider>
        )
      );
      const c = host.querySelector('canvas')!;
      return [c.width, c.style.width, c.style.imageRendering];
    };
    expect(await canvasAt(1)).toEqual([100, '100px', '']);
    expect(await canvasAt(2.5)).toEqual([250, '100px', '']);
    act(() => root.unmount());
  });

  it('keeps the shadow one original pixel away and emboldens in its own colour', () => {
    const context = {
      scale: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as never);
    const canvas = document.createElement('canvas');
    drawText(canvas, ['Week 1'], 15, '#4a3c30', true, 100, 'left', 2);
    expect(context.scale).toHaveBeenCalledWith(2, 2);
    const [shadow, ink] = vi.mocked(context.fillText).mock.calls;
    expect(shadow[1] - ink[1]).toBe(1);
    expect(shadow[2] - ink[2]).toBe(1);
    expect(context.strokeStyle).toBe('#4a3c30');
    expect(context.lineWidth).toBe(TEXT_STROKE);
    spy.mockRestore();
  });
});
