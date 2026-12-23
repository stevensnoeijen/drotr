import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { EnhancedGraphicsContext } from './enhanced-graphics';
import { drawText, ENHANCED_STROKE, Txt } from './text';

describe('text with Enhanced graphics', () => {
  it('is drawn at the display resolution, in the same space on screen', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const canvasAt = async (enhanced: number) => {
      await act(async () =>
        root.render(
          <EnhancedGraphicsContext.Provider value={enhanced}>
            <Txt w={100}>Week 1</Txt>
          </EnhancedGraphicsContext.Provider>
        )
      );
      const c = host.querySelector('canvas')!;
      return [c.width, c.style.width, c.style.imageRendering];
    };
    expect(await canvasAt(0)).toEqual([100, '100px', 'pixelated']);
    expect(await canvasAt(2.5)).toEqual([250, '100px', 'auto']);
    act(() => root.unmount());
  });

  it('is emboldened in its own colour', () => {
    const context = {
      scale: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as never);
    const canvas = document.createElement('canvas');
    drawText(canvas, ['Week 1'], 15, '#4a3c30', false, 100, 'left', 2);
    expect(context.strokeText).toHaveBeenCalledOnce();
    expect(context.strokeStyle).toBe('#4a3c30');
    expect(context.lineWidth).toBe(ENHANCED_STROKE);
    spy.mockRestore();
  });
});
