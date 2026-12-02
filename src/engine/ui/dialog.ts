import {
  BlurFilter,
  fontStringFromTextStyle,
  Container,
  Graphics,
  Text,
  TextStyle,
  type TextStyleOptions,
} from 'pixi.js';

/** A run of text with one look: plain, emphasised or a link. */
export interface Span {
  text: string;
  italic?: boolean;
  /** Makes the span a link that calls this when clicked. */
  onClick?: () => void;
}

/** A piece of one line: consecutive words of one span. */
export interface Run {
  span: number;
  text: string;
  x: number;
  line: number;
}

/**
 * Flows spans into lines of at most `width`, breaking between words. Words
 * of one span on one line are joined into a single run.
 * `measure(text, span)` gives a word's width, `space` a space's.
 */
export function flowSpans(
  spans: Span[],
  width: number,
  measure: (text: string, span: number) => number,
  space: number
): Run[] {
  const runs: Run[] = [];
  let line = 0;
  let x = 0;
  /** Whether the next word needs a space before it. */
  let gap = false;
  spans.forEach((s, si) => {
    const words = s.text.split(/(\s+)/);
    for (const w of words) {
      if (!w) continue;
      if (/^\s+$/.test(w)) {
        gap = x > 0;
        continue;
      }
      const ww = measure(w, si);
      let at = x + (gap ? space : 0);
      if (x > 0 && at + ww > width) {
        line++;
        at = 0;
      }
      const last = runs[runs.length - 1];
      if (last && last.span === si && last.line === line && at > 0) {
        last.text += (gap ? ' ' : '') + w;
      } else {
        runs.push({ span: si, text: w, x: at, line });
      }
      x = at + ww;
      gap = false;
    }
  });
  return runs;
}

export interface ParagraphOptions {
  width: number;
  style: TextStyleOptions;
  lineHeight: number;
  /** Colour of link spans. */
  linkColor?: string;
}

/** A paragraph of spans as Pixi text, wrapped at `width`; links are clickable. */
export function paragraph(spans: Span[], o: ParagraphOptions): Container {
  const box = new Container();
  const styleOf = (s: Span) =>
    new TextStyle({
      ...o.style,
      fontStyle: s.italic ? 'italic' : 'normal',
      fill: s.onClick && o.linkColor ? o.linkColor : o.style.fill,
    });
  const styles = spans.map(styleOf);
  // Advance widths as the browser lays text out (Pixi's own metrics add
  // padding, which makes lines wrap early).
  const ctx = document.createElement('canvas').getContext('2d');
  const width = (t: string, si: number) => {
    if (!ctx) return t.length * 6;
    ctx.font = fontStringFromTextStyle(styles[si]);
    return ctx.measureText(t).width;
  };
  const space = width(' ', 0);
  for (const r of flowSpans(spans, o.width, width, space)) {
    const t = new Text({ text: r.text, style: styles[r.span] });
    t.position.set(r.x, r.line * o.lineHeight);
    const click = spans[r.span].onClick;
    if (click) {
      t.eventMode = 'static';
      t.cursor = 'pointer';
      t.on('pointertap', click);
      // An underline, like a link.
      const u = new Graphics()
        .rect(0, Math.round(o.lineHeight * 0.8), t.width, 1)
        .fill(o.linkColor ?? o.style.fill ?? 0xffffff);
      t.addChild(u);
    }
    box.addChild(t);
  }
  return box;
}

export interface DialogOptions {
  /** Stage size, for the backdrop and centring. */
  stage: { width: number; height: number };
  width: number;
  /** Height of the contents (default: their measured height). */
  contentHeight?: number;
  /** Inner padding: [vertical, horizontal]. */
  padding?: [number, number];
  background?: number;
  border?: { width: number; color: number };
  /** Opacity of the black backdrop over the scene (0 for none). */
  shade?: number;
  /** Soft shadow under the panel. */
  shadow?: boolean;
  /** Called on a click outside the panel. */
  onBackdrop?: () => void;
}

/**
 * A modal panel: a backdrop over the whole stage that takes the pointer (and
 * may close the dialog when clicked), with a framed panel centred on it. Put
 * the dialog's contents in `content` and call `layout()` once they are in.
 */
export class Dialog extends Container {
  readonly content = new Container();
  private backdrop = new Graphics();
  private panel = new Graphics();
  private shadowBox: Graphics | null = null;

  constructor(private readonly o: DialogOptions) {
    super();
    this.backdrop
      .rect(0, 0, o.stage.width, o.stage.height)
      .fill({ color: 0x000000, alpha: o.shade ?? 0 });
    this.backdrop.eventMode = 'static';
    if (o.onBackdrop) this.backdrop.on('pointertap', o.onBackdrop);
    this.addChild(this.backdrop);
    if (o.shadow) {
      this.shadowBox = new Graphics();
      this.shadowBox.filters = [new BlurFilter({ strength: 12 })];
      this.addChild(this.shadowBox);
    }
    // Clicks on the panel stay in the dialog.
    this.panel.eventMode = 'static';
    this.addChild(this.panel, this.content);
  }

  /** Sizes the panel around the content and centres it. */
  layout() {
    const [pv, ph] = this.o.padding ?? [0, 0];
    const b = this.o.border?.width ?? 0;
    const w = this.o.width;
    const inner = this.o.contentHeight ?? Math.ceil(this.content.height);
    const h = inner + 2 * pv + 2 * b;
    const x = Math.round((this.o.stage.width - w) / 2);
    const y = Math.round((this.o.stage.height - h) / 2);
    this.panel.clear();
    this.panel.rect(x, y, w, h).fill(this.o.background ?? 0x000000);
    if (this.o.border) {
      this.panel
        .rect(x + b / 2, y + b / 2, w - b, h - b)
        .stroke({ width: b, color: this.o.border.color });
    }
    this.shadowBox
      ?.clear()
      .rect(x, y + 6, w, h)
      .fill(0x000000);
    this.content.position.set(x + b + ph, y + b + pv);
    return { x, y, w, h };
  }
}
