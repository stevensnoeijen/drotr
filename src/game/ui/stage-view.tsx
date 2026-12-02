import { useEffect, useRef, type CSSProperties } from 'react';

import { fitScale, UiStage } from '~/engine/ui/stage';

import { watchStage } from '../scenes/dev-hook';

/**
 * Mounts a Pixi {@link UiStage} in the page for as long as it is rendered.
 * `fit="window"` scales the 640x480 stage to fit the window; `fit="box"`
 * keeps it 640x480 in CSS pixels for a parent that is itself scaled, and
 * renders at the parent's on-screen resolution.
 */
export function StageView({
  fit,
  cursor,
  onStage,
  style,
}: {
  fit: 'window' | 'box';
  /** CSS cursor for a scale. */
  cursor?: (scale: number) => string;
  /** Gets the stage once it is ready, and null when it goes. */
  onStage: (stage: UiStage | null) => void;
  style?: CSSProperties;
}) {
  const host = useRef<HTMLDivElement>(null);
  // The latest callbacks, so a re-render does not rebuild the stage.
  const latest = useRef({ cursor, onStage });
  useEffect(() => {
    latest.current = { cursor, onStage };
  });
  useEffect(() => {
    const el = host.current!;
    let stage: UiStage | null = null;
    let dead = false;
    let unwatch = () => {};
    const layout = () => {
      if (!stage) return;
      const scale =
        fit === 'window'
          ? fitScale(innerWidth, innerHeight, stage.width, stage.height)
          : Math.max(1, el.getBoundingClientRect().width / stage.width);
      stage.layout(scale, fit === 'window');
      const c = latest.current.cursor;
      if (c) stage.setCursor(c(scale));
    };
    // A scaled parent settles after React applies the new scale.
    const onResize = () => requestAnimationFrame(layout);
    UiStage.create(el)
      .then((s) => {
        if (dead) {
          s.destroy();
          return;
        }
        stage = s;
        unwatch = watchStage(s);
        layout();
        latest.current.onStage(s);
      })
      .catch((e: unknown) => console.error('UI stage failed to start', e));
    addEventListener('resize', onResize);
    return () => {
      dead = true;
      removeEventListener('resize', onResize);
      unwatch();
      if (stage) {
        latest.current.onStage(null);
        stage.destroy();
      }
    };
  }, [fit]);
  return (
    <div
      ref={host}
      style={{
        ...(fit === 'box' ? { width: 640, height: 480 } : {}),
        ...style,
      }}
    />
  );
}
