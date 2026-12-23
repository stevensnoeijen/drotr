import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

import { Txt } from './text';
import { useLongPress } from './use-long-press';

/** How far the tooltip stays from the finger that holds it, in CSS pixels. */
const FINGER = 32;
/** Nearer the window's top than this, the tooltip goes under the finger. */
const TOP_ROOM = 90;

/**
 * Lets a finger reach what the screens inside `area` show on hover: a long press puts the mouse over what is under
 * the finger until it lifts, so its hover image, highlight and help line show as they do for the mouse, and its
 * `title`, which browsers only show for a mouse, comes in a small tooltip. The long press is the right click too.
 *
 * A tap only clicks. Browsers follow it with a made-up mouse that stays over what was tapped, which would leave
 * its hover image on: that mouse's movements are kept from the screens.
 */
export function TouchHover({
  area,
  scale,
}: {
  area: RefObject<HTMLElement | null>;
  /** The scale of the screens, which the tooltip follows. */
  scale: number;
}) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string }>();
  /** What the screens take the mouse to be over, with its ancestors, as it may go away under the finger. */
  const over = useRef<Element[]>([]);
  const sending = useRef(false);

  const send = (type: string, target: Element, at?: MouseEventInit) => {
    sending.current = true;
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, ...at })
    );
    sending.current = false;
  };
  const enter = (target: Element, at?: MouseEventInit) => {
    over.current = ancestry(target);
    send('mouseover', target, at);
  };
  const leave = () => {
    const last = over.current.find((el) => el.isConnected);
    over.current = [];
    if (last) send('mouseout', last);
  };

  useLongPress(area, {
    onPress: ({ target, x, y }) => {
      const at = { clientX: x, clientY: y };
      enter(target, at);
      send('mousemove', target, at);
      send('contextmenu', target, { ...at, button: 2 });
      const text = target.closest('[title]')?.getAttribute('title');
      if (text) setTip({ x, y, text });
    },
    onRelease: () => {
      leave();
      setTip(undefined);
    },
  });

  // A device can have a mouse as well: its movements count again from the first one after a touch.
  const real = useRef({ enter, leave });
  useEffect(() => {
    real.current = { enter, leave };
  });
  useEffect(() => {
    let touch = false;
    const pointer = (e: PointerEvent) => {
      const was = touch;
      touch = e.pointerType === 'touch';
      // The mouse itself may be resting over something: the finger takes over from it.
      if (touch && !was) real.current.leave();
    };
    const mouse = (e: MouseEvent) => {
      const { target } = e;
      if (sending.current || !(target instanceof Element)) return;
      if (!area.current?.contains(target)) return;
      if (touch) {
        e.stopImmediatePropagation();
        return;
      }
      if (e.type === 'mouseover') over.current = ancestry(target);
      else if (e.type === 'mouseout') over.current = [];
      // Back from a touch, the browser may think the mouse was here all along and send no mouseover.
      else if (!over.current.length) real.current.enter(target);
    };
    const capture = { capture: true };
    addEventListener('pointerdown', pointer, capture);
    addEventListener('pointermove', pointer, capture);
    addEventListener('mouseover', mouse, capture);
    addEventListener('mouseout', mouse, capture);
    addEventListener('mousemove', mouse, capture);
    return () => {
      removeEventListener('pointerdown', pointer, capture);
      removeEventListener('pointermove', pointer, capture);
      removeEventListener('mouseover', mouse, capture);
      removeEventListener('mouseout', mouse, capture);
      removeEventListener('mousemove', mouse, capture);
    };
  }, [area]);

  return tip ? (
    <div data-testid="touch-tip" style={tipStyle(tip, scale)}>
      <Txt flow>{tip.text}</Txt>
    </div>
  ) : null;
}

const ancestry = (el: Element | null): Element[] =>
  el ? [el, ...ancestry(el.parentElement)] : [];

/** Above the finger, growing towards the middle of the window so it stays inside. */
function tipStyle(
  { x, y }: { x: number; y: number },
  scale: number
): CSSProperties {
  const right = x > innerWidth / 2;
  const below = y < TOP_ROOM;
  return {
    position: 'fixed',
    ...(right ? { right: innerWidth - x } : { left: x }),
    ...(below ? { top: y + FINGER } : { bottom: innerHeight - y + FINGER }),
    transform: `scale(${scale})`,
    transformOrigin: `${below ? 'top' : 'bottom'} ${right ? 'right' : 'left'}`,
    zIndex: 60,
    padding: '2px 5px 3px',
    background: '#000000c0',
    border: '1px solid #c8a050',
    borderRadius: 3,
    pointerEvents: 'none',
  };
}
