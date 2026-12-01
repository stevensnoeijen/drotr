import { Container, Graphics } from 'pixi.js';

import { BitmapText, measureText, type TextOptions } from './bitmap-text';

/** The result of a key press in a text field. */
export interface Edit {
  value: string;
  /** Enter was pressed. */
  submit: boolean;
  /** The key was used by the field. */
  used: boolean;
}

/**
 * Applies one key press (`KeyboardEvent.key`) to a single-line value that is
 * edited at its end: printable characters are appended up to `maxLength`,
 * Backspace deletes, Enter submits.
 */
export function editText(value: string, key: string, maxLength: number): Edit {
  if (key === 'Enter') return { value, submit: true, used: true };
  if (key === 'Backspace') {
    return { value: value.slice(0, -1), submit: false, used: true };
  }
  if ([...key].length === 1) {
    const next = [...value].length < maxLength ? value + key : value;
    return { value: next, submit: false, used: true };
  }
  return { value, submit: false, used: false };
}

export interface TextFieldOptions {
  text: TextOptions;
  value: string;
  maxLength: number;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  /** Caret blink half-period. */
  blinkMs?: number;
}

/**
 * A single-line text input in pixel text with a blinking caret at the end.
 * It has no focus of its own: the scene passes it key presses
 * (`handleKey`) and frame times (`tick`) while it is active.
 */
export class TextField extends Container {
  private shown: BitmapText;
  private caret = new Graphics();
  private v: string;
  private clock = 0;

  constructor(private readonly o: TextFieldOptions) {
    super();
    this.v = o.value;
    this.shown = new BitmapText(o.value, o.text);
    this.caret.rect(0, 1, 1, o.text.cell - 1).fill(o.text.color ?? '#ffffff');
    this.addChild(this.shown, this.caret);
    this.placeCaret();
  }

  get value() {
    return this.v;
  }

  handleKey(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const r = editText(this.v, e.key, this.o.maxLength);
    if (!r.used) return false;
    if (r.value !== this.v) {
      this.v = r.value;
      this.shown.setText(r.value);
      this.placeCaret();
      this.o.onChange?.(r.value);
    }
    this.clock = 0;
    this.caret.visible = true;
    if (r.submit) this.o.onSubmit?.(this.v);
    return true;
  }

  tick(dtMs: number) {
    this.clock += dtMs;
    const half = this.o.blinkMs ?? 500;
    this.caret.visible = Math.floor(this.clock / half) % 2 === 0;
  }

  private placeCaret() {
    const t = this.o.text;
    this.caret.x = this.v ? measureText(t.font, t.cell, this.v) - 2 : 0;
  }
}
