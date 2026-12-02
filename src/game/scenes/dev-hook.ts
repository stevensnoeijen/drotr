import type { UiStage } from '~/engine/ui/stage';

/**
 * Dev-only `window.__screen`: which screen and Pixi scene are up, and a way
 * to drive the scenes without pointer input, for browser tests and the
 * console (the canvas has no DOM elements to select).
 */
export interface ScreenHook {
  /** The app's screen: 'menu', 'options', 'council', 'battle', ... */
  readonly screen: string;
  /** The Pixi scene on top ('menu', 'options', 'load', 'save', 'credits', 'intro', 'cinema', 'game-menu'), or null. */
  readonly scene: string | null;
  /** True once that scene is up and no fade is running. */
  readonly ready: boolean;
  /** Named actions of the scene, e.g. `item:4`, `about`, `closeAbout`, `close`. */
  actions(): string[];
  /** Performs a named action; false when the scene has none by that name. */
  act(name: string): boolean;
  /** Named parts of the scene shown now, e.g. `menu-0`, `remake-title`, `disclaimer`. */
  regions(): string[];
  /** Where a named part is on the page, in client pixels (to click it for real), or null. */
  rect(name: string): { x: number; y: number; w: number; h: number } | null;
}

let screen = '';
const stages: UiStage[] = [];

/** The stage whose scene is on top: the newest visible one with a scene. */
const top = () =>
  [...stages].reverse().find((s) => s.visible && s.scenes.current) ?? null;

const hook: ScreenHook = {
  get screen() {
    return screen;
  },
  get scene() {
    return top()?.scenes.current?.name ?? null;
  },
  get ready() {
    const s = top();
    return !!s && !s.scenes.fading;
  },
  actions: () => top()?.scenes.current?.actions() ?? [],
  act: (name) => top()?.scenes.current?.perform(name) ?? false,
  regions: () => top()?.scenes.current?.shownRegions() ?? [],
  rect: (name) => {
    const s = top();
    const r = s?.scenes.current?.regionOf(name);
    return s && r ? s.clientRect(r) : null;
  },
};

/** Tells the hook which app screen is up. */
export function setDevScreen(name: string) {
  screen = name;
}

/** Lets the hook see a stage until the returned function is called. */
export function watchStage(stage: UiStage): () => void {
  stages.push(stage);
  return () => {
    const i = stages.indexOf(stage);
    if (i >= 0) stages.splice(i, 1);
  };
}

if (import.meta.env.DEV) {
  (window as unknown as { __screen: ScreenHook }).__screen = hook;
}
