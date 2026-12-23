import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';

import { EnhancedGraphicsContext } from './enhanced-graphics';
import { Txt } from './text';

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
});
