import { useEffect, useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect, type Rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { applyBattle, inBattle, type GameState } from '../campaign/state';
import { countyBuildings } from '../campaign/construction';
import {
  startBattle,
  type BattleHandle,
  type BattleResult,
  type Command,
} from '../battle/battle';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import { FONT, Txt } from '../ui/text';
import { cursorCss } from '../ui/cursor';
import { GameMenu } from './game-menu';
import { writeSave } from '../campaign/save';

/** Side panel: BATTLE.ART (0,0xe60)-(0xa0,0x1040), minimap hole at (19,18)-(138,141). */
const PANEL = rect(0, 0xe60, 0xa0, 0x1040);
const MINIMAP = { x: 18, y: 18, w: 124, h: 124 }; // drawn over the panel: the atlas packs other sprites into the hole
/** Order buttons from the battle setup's FUN_0045db60 calls: screen position, normal/hover rects (40x40), hotkey. */
const BUTTONS: {
  cmd: Command;
  key: string;
  x: number;
  y: number;
  y0: number;
  label: string;
}[] = [
  { cmd: 'walk', key: 'W', x: 0xf, y: 0xaa, y0: 0xe60, label: 'Walk' },
  { cmd: 'attack', key: 'A', x: 0x3c, y: 0xaa, y0: 0xe88, label: 'Attack' },
  { cmd: 'stop', key: 'S', x: 0x69, y: 0xaa, y0: 0xeb0, label: 'Stop' },
  { cmd: 'guard', key: 'G', x: 0xf, y: 0xd7, y0: 0xed8, label: 'Guard' },
  { cmd: 'patrol', key: 'P', x: 0x3c, y: 0xd7, y0: 0xf00, label: 'Patrol' },
  { cmd: 'flee', key: 'F', x: 0x69, y: 0xd7, y0: 0xf28, label: 'Flee' },
  { cmd: 'leave', key: 'L', x: 0xf, y: 0x104, y0: 0xf50, label: 'Leave' },
  {
    cmd: 'manoeuvre',
    key: 'M',
    x: 0x3c,
    y: 0x104,
    y0: 0xf78,
    label: 'Manouvre (not reconstructed)',
  },
  {
    cmd: 'coward',
    key: 'C',
    x: 0xf,
    y: 0x174,
    y0: 0xfa0,
    label: 'Coward: wimp out at first blood',
  },
  { cmd: 'normal', key: 'N', x: 0x3c, y: 0x174, y0: 0xfc8, label: 'Normal' },
  {
    cmd: 'berserk',
    key: 'B',
    x: 0x69,
    y: 0x174,
    y0: 0xff0,
    label: 'Berserk: no surrender, no mercy',
  },
];
const btnRect = (y0: number, hover: boolean): Rect =>
  rect(hover ? 200 : 0xa0, y0, hover ? 0xf0 : 200, y0 + 40);
const COUNCIL_BTN = {
  x: 0x27,
  y: 0x136,
  normal: rect(0x166, 0xe60, 0x1b8, 0xe82),
  hover: rect(0x166, 0xe82, 0x1b8, 0xea4),
};

/** Battle mode for the first pending battle; the result is written back into the campaign. */
export function BattleScreen({
  art,
  gd,
  go,
  game,
  settings,
  onSettings,
  onGame,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  settings: number[];
  onSettings: (v: number[]) => void;
  onGame: (s: GameState) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<BattleHandle | null>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState({
    player: 0,
    enemy: 0,
    selected: 0,
    mode: null as Command | null,
  });
  const [result, setResult] = useState<BattleResult | null>(null);
  const [menu, setMenu] = useState(false);
  const [tip, setTip] = useState('');
  const [scale, setScale] = useState(1);
  // The latest campaign, for the autosave timer.
  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  });
  const b = game.battles[0];
  const playerAttacks = b.attacker === 'player';
  const canLeave = game.counties.some((c) => c.owner === 'player'); // the opening battle for Fagaras: nowhere to retreat
  useEffect(() => {
    const fit = () => setScale(innerHeight / 480);
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    let dead = false;
    const el = host.current!;
    startBattle(
      el,
      art,
      gd,
      {
        county: b.county,
        from: b.from,
        player: playerAttacks ? b.attackers : b.defenders,
        enemy: playerAttacks ? b.defenders : b.attackers,
        playerAttacks,
        speed: settings[5],
        scrollSpeed: settings[6],
        canLeave,
        ownCounty: game.counties[b.county].owner === 'player',
        buildings: countyBuildings(gd, game, b.county),
        damage: game.counties[b.county].damage,
        knownMap: !!game.counties[b.county].intel?.map,
        veterans: playerAttacks
          ? [b.veterans ?? {}, game.counties[b.county].veterans ?? {}]
          : [game.counties[b.county].veterans ?? {}, b.veterans ?? {}],
        health: playerAttacks
          ? [b.health ?? 1, game.counties[b.county].health ?? 1]
          : [game.counties[b.county].health ?? 1, b.health ?? 1],
        resume:
          game.battleSnapshot?.county === b.county
            ? game.battleSnapshot
            : undefined,
      },
      (r) => !dead && setResult(r)
    ).then((h) => {
      if (dead) {
        h.destroy();
        return;
      }
      handle.current = h;
      const c = mini.current;
      if (c) h.drawMinimap(c.getContext('2d')!, c.width, c.height);
    });
    let ticks = 0;
    const t = setInterval(() => {
      const h = handle.current;
      if (!h) return;
      if (++ticks % 75 === 0 && !gameRef.current.outcome) {
        const s = { ...gameRef.current, battleSnapshot: h.snapshot() };
        writeSave('auto', `Battle, week ${s.week}, ${s.year}`, s);
      } // autosave every 15 s
      setStatus(h.status());
      const c = mini.current;
      if (c) h.drawMinimap(c.getContext('2d')!, c.width, c.height);
    }, 200);
    return () => {
      dead = true;
      clearInterval(t);
      handle.current?.destroy();
      handle.current = null;
      el.replaceChildren();
    };
  }, [b]); // eslint-disable-line react-hooks/exhaustive-deps -- one Pixi battle per pending battle
  useEffect(() => {
    handle.current?.setPaused(menu);
  }, [menu]);
  /** The campaign with the battle as it stands now, for saving from the Esc menu (and the autosave when it opens). */
  const [withBattle, setWithBattle] = useState(game);
  useEffect(() => {
    if (!menu || !handle.current) return;
    const s = { ...game, battleSnapshot: handle.current.snapshot() };
    setWithBattle(s);
    writeSave('auto', `Battle, week ${s.week}, ${s.year}`, s);
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps -- snapshot once per menu opening
  useEffect(() => {
    handle.current?.setSettings(settings[5], settings[6]);
  }, [settings]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !result) setMenu((m) => !m);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [result]);
  const finish = () => {
    if (!result) return;
    const playerWon = result.winner === 0;
    const [mine, theirs] = result.survivors;
    const winner = playerWon === playerAttacks ? 'attacker' : 'defender';
    const pa = playerAttacks ? 0 : 1,
      pd = 1 - pa; // result index of the attacker and the defender
    onGame({
      ...applyBattle(
        gd,
        game,
        b,
        winner,
        playerAttacks ? mine : theirs,
        playerAttacks ? theirs : mine,
        {
          veterans: {
            attacker: result.veterans[pa],
            defender: result.veterans[pd],
          },
          health: { attacker: result.health[pa], defender: result.health[pd] },
          damage: result.damage,
        }
      ),
      battleSnapshot: undefined,
    });
    go('council');
  };
  const leaveLocked = (c: Command) =>
    (c === 'flee' || c === 'leave') && !canLeave;
  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      {/* original 160x480 side panel, scaled to the window height */}
      <div
        style={{
          width: 160 * scale,
          height: '100%',
          flex: 'none',
          position: 'relative',
          cursor: cursorCss(art, 'battle', scale),
        }}
      >
        <div
          style={{
            width: 160,
            height: 480,
            position: 'absolute',
            left: 0,
            top: 0,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
          }}
        >
          <ArtImage
            art={art}
            sheet="battle"
            src={PANEL}
            style={{ pointerEvents: 'none' }}
          />
          <canvas
            ref={mini}
            width={MINIMAP.w}
            height={MINIMAP.h}
            data-testid="minimap"
            style={{
              position: 'absolute',
              left: MINIMAP.x,
              top: MINIMAP.y,
              width: MINIMAP.w,
              height: MINIMAP.h,
              imageRendering: 'pixelated',
              background:
                '#000' /* covers the sprites the atlas packs into the hole until the first draw */,
            }}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              handle.current?.centerOn(
                (e.clientX - r.left) / r.width,
                (e.clientY - r.top) / r.height
              );
            }}
          />
          {BUTTONS.map((btn) => {
            const locked = leaveLocked(btn.cmd) || btn.cmd === 'manoeuvre';
            const active = status.mode === btn.cmd;
            return (
              <div
                key={btn.cmd}
                data-testid={`cmd-${btn.cmd}`}
                onMouseEnter={() => setTip(`${btn.label} - ${btn.key}`)}
                onMouseLeave={() => setTip('')}
              >
                <ArtButton
                  art={art}
                  sheet="battle"
                  x={btn.x}
                  y={btn.y}
                  normal={btnRect(btn.y0, active)}
                  hover={btnRect(btn.y0, true)}
                  disabled={locked}
                  sound={0x29}
                  onClick={() => handle.current?.command(btn.cmd)}
                />
              </div>
            );
          })}
          <div
            onMouseEnter={() =>
              setTip(
                canLeave
                  ? 'Retreat to the council'
                  : 'There is no retreat from Fagaras'
              )
            }
            onMouseLeave={() => setTip('')}
            data-testid="cmd-council"
          >
            <ArtButton
              art={art}
              sheet="battle"
              x={COUNCIL_BTN.x}
              y={COUNCIL_BTN.y}
              normal={COUNCIL_BTN.normal}
              hover={COUNCIL_BTN.hover}
              disabled={!canLeave}
              onClick={() => handle.current?.retreat()}
            />
          </div>
          <Txt x={18} y={418} w={124} cell={13}>
            {tip || `Ours ${status.player}  Foes ${status.enemy}`}
          </Txt>
          <Txt x={18} y={436} w={124} cell={13}>
            {status.selected ? `${status.selected} selected` : 'Esc: menu'}
          </Txt>
        </div>
      </div>
      <div
        ref={host}
        data-testid="battle"
        style={{ flex: 1, position: 'relative' }}
      />
      {menu && !result && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: '#0006',
          }}
        >
          <div
            style={{
              width: 640,
              height: 480,
              position: 'relative',
              transform: `scale(${Math.min(innerWidth / 640, innerHeight / 480)})`,
              cursor: cursorCss(art, 'menu'),
            }}
          >
            <GameMenu
              art={art}
              gd={gd}
              go={(sc) => {
                if (sc === 'menu') onGame(withBattle);
                go(sc);
              }}
              game={withBattle}
              settings={settings}
              onSettings={onSettings}
              onLoad={(s) => {
                onGame(s);
                go(inBattle(s) ? 'battle' : 'council');
              }}
              onClose={() => setMenu(false)}
            />
          </div>
        </div>
      )}
      {result && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: '#0008',
          }}
        >
          <div
            style={{
              fontFamily: FONT,
              color: '#3a2410',
              background: '#e8d6b0',
              border: '3px double #6a4a20',
              padding: 20,
              textAlign: 'center',
              minWidth: 280,
            }}
          >
            <div style={{ fontSize: 26 }}>
              {result.winner === 0 ? 'Victory' : 'Defeat'}
            </div>
            <p>
              {result.winner === 0
                ? `The field of ${gd.counties[b.county].name} is ours.`
                : `Our army has been driven from ${gd.counties[b.county].name}.`}
            </p>
            <button style={{ fontFamily: FONT, fontSize: 15 }} onClick={finish}>
              Return to the council
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
