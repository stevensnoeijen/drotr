/**
 * The small template language the catalog spec and the per-language
 * overrides are written in. A template spells out a message as the
 * executable stores it, fragment by fragment, so every fragment can be
 * checked against (and found in) the extracted strings:
 *
 * - `|` separates two fragments on one line; they are joined with a space,
 *   or without one when the second starts with punctuation (`, with`);
 * - a line break (`\n`) starts a new line of the message;
 * - `{{name}}` is a value the game fills in, as in i18next. Names starting
 *   with `county` stand for a county name, which the executable stores as a
 *   list of all twelve names right where the value goes.
 *
 * `The storehouses of|{{county}}\nhave been ravaged by fire.` renders to the
 * i18next string `The storehouses of {{county}}\nhave been ravaged by fire.`
 */

export type Part = { text: string } | { arg: string };
export type Line = Part[];

const ARG = /^\{\{(\w+)\}\}$/;
const JOINS_WITHOUT_SPACE = /^[.,!?;:]/;

/** Thrown for a template that cannot be parsed. */
export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateError';
  }
}

/** The lines and parts of a template. Fragments are trimmed. */
export function parseTemplate(template: string): Line[] {
  return template.split('\n').map((line) =>
    line.split('|').map((raw): Part => {
      const part = raw.trim();
      if (!part) throw new TemplateError(`empty fragment in "${template}"`);
      const arg = ARG.exec(part);
      if (arg) return { arg: arg[1] };
      if (part.includes('{{')) {
        throw new TemplateError(
          `a value must be a fragment of its own: "${part}" in "${template}"`
        );
      }
      return { text: part };
    })
  );
}

/** The fragments of a template, in reading order. */
export const fragments = (lines: Line[]): string[] =>
  lines.flatMap((l) => l.flatMap((p) => ('text' in p ? [p.text] : [])));

/** The values of a template, in reading order. */
export const args = (lines: Line[]): string[] =>
  lines.flatMap((l) => l.flatMap((p) => ('arg' in p ? [p.arg] : [])));

/** Whether a value stands for a county name. */
export const isCountyArg = (name: string): boolean => name.startsWith('county');

/** The i18next string of a template, with its fragments replaced by `texts` (in reading order). */
export function renderTemplate(
  lines: Line[],
  texts: readonly string[] = fragments(lines)
): string {
  let k = 0;
  return lines
    .map((line) =>
      line.reduce((out, part, i) => {
        const piece = 'arg' in part ? `{{${part.arg}}}` : texts[k++].trim();
        if (i === 0) return piece;
        return JOINS_WITHOUT_SPACE.test(piece)
          ? out + piece
          : `${out} ${piece}`;
      }, '')
    )
    .join('\n');
}

/** A template with the same lines and values as `lines`, its fragments replaced by `texts`. */
export function retext(lines: Line[], texts: readonly string[]): Line[] {
  let k = 0;
  return lines.map((line) =>
    line.map((p): Part => ('arg' in p ? p : { text: texts[k++].trim() }))
  );
}
