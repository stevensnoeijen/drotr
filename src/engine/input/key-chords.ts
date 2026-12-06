/** A key press as a chord name: modifiers in the order `ctrl+alt+shift+`, then the key. */
export function chordOf(e: KeyboardEvent): string {
  const mods =
    (e.ctrlKey ? 'ctrl+' : '') +
    (e.altKey ? 'alt+' : '') +
    (e.shiftKey ? 'shift+' : '') +
    (e.metaKey ? 'meta+' : '');
  return mods + keyName(e);
}

/**
 * The key's own name, independent of shift and the keyboard layout where
 * that matters: letters and digits come from the physical key (so
 * shift + 1 is still `1`), anything else from `key` lowercased (`f2`, `tab`,
 * `backspace`, `arrowleft`, and `space` for the space bar).
 */
function keyName(e: KeyboardEvent): string {
  const code = e.code ?? '';
  const m = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  if (m) return (m[1] ?? m[2]).toLowerCase();
  return e.key === ' ' ? 'space' : e.key.toLowerCase();
}

/** Puts a written chord such as `shift+ctrl+S` in the canonical order of {@link chordOf}. */
export function normaliseChord(chord: string): string {
  const parts = chord.toLowerCase().split('+');
  // A chord ending in "+" is the plus key itself.
  const key = parts.pop() || '+';
  const has = (m: string) => parts.includes(m);
  return (
    (has('ctrl') ? 'ctrl+' : '') +
    (has('alt') ? 'alt+' : '') +
    (has('shift') ? 'shift+' : '') +
    (has('meta') ? 'meta+' : '') +
    key
  );
}

/**
 * Binds key chords (`ctrl+s`, `ctrl+shift+s`, `ctrl+backspace`, `f2`,
 * `space`) to actions. The modifiers must match exactly, so `s` does not
 * fire on ctrl + s. A matched press is swallowed (default prevented), so
 * the browser keeps its own ctrl + s, F5 or Tab. Nothing fires while
 * `enabled` says no. Returns the function that unbinds them.
 *
 * Several tables can be bound side by side; the first that has the chord
 * gets it, so features add their own table instead of growing one.
 */
export function bindKeyChords(
  bindings: Record<string, (e: KeyboardEvent) => void>,
  enabled: () => boolean = () => true,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  const actions = new Map(
    Object.entries(bindings).map(([k, f]) => [normaliseChord(k), f])
  );
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (!enabled()) return;
    const action = actions.get(chordOf(k));
    if (!action) return;
    k.preventDefault();
    action(k);
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}
