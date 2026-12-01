/**
 * Binds single-key shortcuts (case-insensitive, e.g. `w` or `W`) to actions.
 * Key presses with ctrl or meta held are left to the browser, and nothing
 * fires while `enabled` says no (e.g. when the game is paused). Returns the
 * function that unbinds them.
 */
export function bindHotkeys(
  bindings: Record<string, () => void>,
  enabled: () => boolean = () => true,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  const actions = new Map(
    Object.entries(bindings).map(([k, f]) => [k.toLowerCase(), f])
  );
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (!enabled() || k.ctrlKey || k.metaKey) return;
    actions.get(k.key.toLowerCase())?.();
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}
