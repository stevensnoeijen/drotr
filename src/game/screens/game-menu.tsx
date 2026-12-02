import { useEffect, useRef, useState } from 'react';

import type { UiStage } from '~/engine/ui/stage';

import type { GameState } from '../campaign/state';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { showGameMenu } from '../scenes/game-menu-scene';
import { cursorCss } from '../ui/cursor';
import { StageView } from '../ui/stage-view';
import type { Screen } from './screen';

/**
 * The Esc menu in council and battle, drawn in Pixi on its own stage over the
 * 640x480 screen it is placed in (see `showGameMenu`).
 */
export function GameMenu({
  art,
  go,
  game,
  settings,
  onSettings,
  onLoad,
  onClose,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  settings: number[];
  onSettings: (v: number[]) => void;
  onLoad: (s: GameState) => void;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<UiStage | null>(null);
  // The latest props: the scenes call back long after they are built.
  const latest = useRef({ go, game, settings, onSettings, onLoad, onClose });
  useEffect(() => {
    latest.current = { go, game, settings, onSettings, onLoad, onClose };
  });
  useEffect(() => {
    if (!stage) return;
    const l = () => latest.current;
    showGameMenu(stage.scenes, {
      art,
      game: l().game,
      settings: () => l().settings,
      onSettings: (v) => l().onSettings(v),
      onLoad: (s) => l().onLoad(s),
      onMainMenu: () => l().go('menu'),
      onClose: () => l().onClose(),
    });
  }, [stage, art]);
  return (
    <StageView
      fit="box"
      cursor={(scale) => cursorCss(art, 'menu', scale)}
      onStage={setStage}
      style={{ position: 'absolute', inset: 0 }}
    />
  );
}
