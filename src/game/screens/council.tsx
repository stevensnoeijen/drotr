import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Screen } from './screen';
import { rect, type Rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import { minimapRect as minimap } from '../data/minimaps';
import {
  BATTLE_KINDS,
  KIND_NAMES,
  KINDS,
  type GameData,
  type Kind,
} from '../data/gamedata';
import {
  applyBattle,
  armySize,
  autoResolve,
  canTrain,
  cancelOrder,
  countyIncome,
  endWeek,
  orderMove,
  toggleTraining,
  trainingCost,
  type Army,
  type GameState,
  type History,
  type Side,
} from '../campaign/state';
import {
  BUILD_NAMES,
  countyBuildings,
  type BuildKind,
} from '../campaign/construction';
import {
  ARMAMENT_NEEDED,
  MAX_LEVEL,
  canCancelUpgrade,
  canUpgrade,
  toggleUpgrade,
  upgradeGold,
  upgradeWeeks,
  unitStat,
  upgrading,
  type Track,
} from '../campaign/levels';
import {
  trainable,
  weeklyIncome,
  withAccounts,
} from '../campaign/council-view';
import { Constructions } from './constructions';
import { cursorCss } from '../ui/cursor';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import { CELL, INK, textStyle, Txt } from '../ui/text';
import { audio, SFX, TRAIN_VOICE } from '../audio/sounds';
import type { CountyId } from '../i18n';

/** Council object: FUN_00431fc2(0xf, 0x1e, five panel rects…) from FUN_00415550 — panel origin and source rects. */
const PANEL = { x: 0xf, y: 0x1e };
type Tab =
  'training' | 'movements' | 'constructions' | 'information' | 'administration';
const TABS: Tab[] = [
  'training',
  'movements',
  'constructions',
  'information',
  'administration',
];
const PANEL_SRC: Record<Tab, Rect> = {
  training: rect(0, 0x4ba, 0xfb, 0x64a),
  movements: rect(0xfb, 0x4ba, 0x1f6, 0x64a),
  constructions: rect(0, 0x64a, 0xfb, 0x7da),
  information: rect(0xfb, 0x64a, 0x1f6, 0x7da),
  administration: rect(0, 0x7da, 0xfb, 0x96a),
};
const TAB_BANDS = [0, 0x61, 0xa5, 0xe9, 0x12d, 0x18e]; // FUN_004393fe hotspots, x +5..+0x32
/** Panel-relative layout from FUN_004393fe: content rect (0x38,0x50)-(0xf0,0x152), training rows at y 0x62+30i,
 *  unit button 0x38..0x68, eight stat columns at x 0x6a+17j; title "In <county>" at (0x69,0x32). */
const CONTENT = { x: 0x38, y: 0x50, w: 0xf0 - 0x38, h: 0x152 - 0x50 };
const TITLE = { x: 0x69, y: 0x32 };
/** Help line in the panel's bottom box: screen (0x4d,0x17c) and second line (0x4d,0x18b). */
const HELP = { x: 0x4d, y: 0x17c, y2: 0x18b };
/** Unit buttons in COUNCIL.ART: row = unit type, normal x 542, pressed x 591, 48x28. */
const unitButton = (k: Kind, pressed: boolean) =>
  rect(pressed ? 591 : 542, 1149 + 29 * k, pressed ? 639 : 590, 1177 + 29 * k);
/** End-of-week seal: FUN_0045db60(0x20c,0x160, normal 0x230,0x1e0-0x27d,0x22e, hover 0x230,0x230-0x27d,0x27e). */
const SEAL = {
  x: 0x20c,
  y: 0x160,
  normal: rect(0x230, 0x1e0, 0x27d, 0x22e),
  hover: rect(0x230, 0x230, 0x27d, 0x27e),
};
/** Resource box in COUNCIL.ART (the frame with the five pictures baked in), drawn at (293,253) in the original. */
const RES_BOX = { x: 293, y: 253, src: rect(320, 3324, 520, 3503) };
/** Date labels are sprites in COUNCIL.ART; the year and week numbers are text centred below them. */
const DATE = {
  anno: { x: 508, y: 252, src: rect(523, 3324, 625, 3339) },
  week: { x: 541, y: 294, src: rect(555, 3365, 597, 3381) },
  yearY: 270,
  weekY: 314,
  cx: 558,
};
/** Line graph inset of the resource box (box-relative 7,91 to 194,171). */
const GRAPH = { x: 300, y: 344, w: 187, h: 80 };
/** "Accounts" pop-up with its Next arrow baked in, and where its text goes (popup-relative). */
const ACCOUNTS = {
  src: rect(0, 3310, 318, 3545),
  x: 161,
  y: 122,
  text: { x: 25, y: 62, w: 268 },
  next: { x: 205, y: 196, w: 90, h: 22 },
};
const MAP = { x: 243, y: 24 }; // fitted so all 40 movement arrows (FUN_004316e4) sit on their county borders
const ARROW_X = [0x1c9, 0x1d8, 0x1ee, 0x20a, 0x220, 0x22f, 0x245, 0x261, 0x277];
const variant = (owner: Side, selected: boolean) =>
  selected ? 2 : owner === 'player' ? 0 : owner === 'sultan' ? 1 : 3;
const SIDE_NAME: Record<Side, string> = {
  player: 'Vlad',
  sultan: 'the Sultan',
  boyar: 'the boyars',
};
/** Training columns, in the order of the help strings at 0x491910: cost, time, attack, accuracy, defence, stamina, speed, range. */
const STAT_COLS = [
  'costGold',
  'buildTime',
  'attack',
  'accuracy',
  'defence',
  'hp',
  'speed',
  'range',
] as const;
/** Their help (`council.stats.*`). */
const STAT_HELP = [
  'cost',
  'time',
  'attack',
  'accuracy',
  'defence',
  'stamina',
  'speed',
  'range',
] as const;
/** The training buttons' help (`council.train.*`): "Train five swordsmen", ... */
const TRAIN_HELP = {
  0: 'swordsmen',
  1: 'crossbowmen',
  3: 'knights',
  5: 'juggernaut',
  6: 'catapult',
  7: 'cannon',
  8: 'spies',
} as const satisfies Record<Kind, string>;
/** A county's catalog id, e.g. `tirgo`. */
const countyId = (gd: GameData, county: number) =>
  gd.counties[county].map as CountyId;
/** A two-line help text as the help bar's two lines. */
const helpLines = (text: string) => text.split('\n') as [string, string?];

export function Council({
  art,
  gd,
  go,
  game,
  onGame,
  paused,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  onGame: (s: GameState) => void;
  paused?: boolean;
}) {
  const { t: tr } = useTranslation();
  const [tab, setTab] = useState<Tab>('training');
  const firstOwn = game.counties.findIndex((c) => c.owner === 'player');
  const [sel, setSel] = useState(firstOwn >= 0 ? firstOwn : 3);
  const [hoverCounty, setHoverCounty] = useState(-1);
  const [help, setHelp] = useState<[string, string?]>(['']);
  const [moveTo, setMoveTo] = useState(-1);
  const [send, setSend] = useState<Army>({});
  const [graphs, setGraphs] = useState<boolean[]>([
    true,
    true,
    true,
    true,
    true,
  ]);
  const message = game.messages?.[0];
  const nextMessage = () =>
    onGame({ ...game, messages: game.messages?.slice(1) });
  const income = weeklyIncome(gd, game);
  const c = game.counties[sel];
  const planning = tab === 'movements' && c.owner === 'player';
  const target =
    planning && gd.counties[sel].neighbours.includes(moveTo)
      ? moveTo
      : planning
        ? gd.counties[sel].neighbours[0]
        : -1;
  /** In the Movements tab a click on a neighbouring county picks it as the destination, any other click selects. */
  /** "Select the troops you wish to move. Then move your cursor over a county. The cursor turns into a sword if the move
   *  is possible. Click to execute a movement." Without troops chosen, the click only picks the destination. */
  const canSend = (i: number) =>
    planning && gd.counties[sel].neighbours.includes(i);
  const pickCounty = (i: number) => {
    if (canSend(i) && armySize(send)) {
      audio.play(SFX.councilButton);
      onGame(orderMove(gd, game, sel, i, send));
      setSend({});
      setMoveTo(i);
      return;
    }
    if (canSend(i)) {
      setMoveTo(i);
      return;
    }
    setSel(i);
    setMoveTo(-1);
    setSend({});
  };
  const trainKind = (k: Kind) => {
    if (ARMAMENT_NEEDED[k] > game.armament) return;
    const t = c.training[k];
    const next = toggleTraining(gd, game, sel, k);
    if (next === game) return;
    audio.play(
      t
        ? [0, 1, 3, 8].includes(k)
          ? SFX.trainCancel
          : SFX.trainCancelOther
        : TRAIN_VOICE[k]
    );
    onGame(next);
  };
  /** The Upgrade buttons (FUN_00435c41 -> FUN_004335f5), with the sounds of a start per track and of a cancel. */
  const clickUpgrade = (t: Track) => {
    if (game[t] >= MAX_LEVEL[t]) return;
    const next = toggleUpgrade(game, t);
    if (next === game) return;
    audio.play(
      upgrading(next, t)
        ? t === 'armament'
          ? SFX.upgradeArmament
          : SFX.upgradeArchitecture
        : SFX.upgradeCancel
    );
    onGame(next);
  };
  const battle = game.battles[0];
  const endTheWeek = (sound = true) => {
    if (!battle && !game.outcome && !message) {
      if (sound) audio.play(SFX.endWeek);
      onGame(withAccounts(endWeek(gd, game)));
    }
  };
  // keyboard, as listed in the council help (0x46d800 strings)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (paused || (e.target as HTMLElement)?.closest?.('input, select'))
        return;
      const key = e.key.toLowerCase();
      if (message) {
        if (key === 'n' || key === 'enter' || key === ' ') {
          e.preventDefault();
          nextMessage();
        }
        return;
      }
      if (e.ctrlKey && /^[1-5]$/.test(key)) {
        e.preventDefault();
        setGraphs((g) => g.map((v, i) => (i === +key - 1 ? !v : v)));
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tabIdx = TABS.indexOf(tab);
      if (key === 'arrowright' || key === 'arrowdown') {
        e.preventDefault();
        setSel((x) => (x + 1) % 12);
        setMoveTo(-1);
      } else if (key === 'arrowleft' || key === 'arrowup') {
        e.preventDefault();
        setSel((x) => (x + 11) % 12);
        setMoveTo(-1);
      } else if (key === 'tab') {
        e.preventDefault();
        setTab(TABS[(tabIdx + (e.shiftKey ? 4 : 1)) % 5]);
      } else if (/^[1-5]$/.test(key)) setTab(TABS[+key - 1]);
      else if (key === 'a' && tab !== 'training')
        setTab(TABS[(tabIdx + 4) % 5]);
      else if (key === 'z') setTab(TABS[(tabIdx + 1) % 5]);
      else if (key === 'i') setTab('information');
      else if (key === 'enter') endTheWeek();
      else if (tab === 'administration' && UPGRADE_KEYS[key])
        clickUpgrade(UPGRADE_KEYS[key]);
      else if (
        tab === 'training' &&
        c.owner === 'player' &&
        TRAIN_KEYS[key] !== undefined
      )
        trainKind(TRAIN_KEYS[key]);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  const fightAuto = () => {
    const r = autoResolve(
      gd,
      battle.attackers,
      battle.defenders,
      1.2,
      game.armament
    );
    onGame(applyBattle(gd, game, battle, r.winner, r.attackers, r.defenders));
  };
  const tip = (a: string, b?: string) => ({
    onMouseEnter: () => setHelp([a, b]),
    onMouseLeave: () => setHelp(['']),
  });
  const P = (x: number, y: number) => ({ x: PANEL.x + x, y: PANEL.y + y });

  return (
    <>
      <ArtImage art={art} sheet="council" src={rect(0, 0, 640, 480)} />
      {/* province map (FUN_00415550 pieces) */}
      {gd.counties.map((k) => {
        const p = k.piece;
        const v = variant(
          game.counties[k.id].owner,
          k.id === sel || k.id === hoverCounty
        );
        return (
          <ArtImage
            key={k.id}
            art={art}
            sheet="council"
            src={rect(v * 0x89, p.y, v * 0x89 + p.w, p.y + p.h)}
            x={MAP.x + p.dx}
            y={MAP.y + p.dy}
            style={{ pointerEvents: 'none' }}
          />
        );
      })}
      <CountyHitMap
        gd={gd}
        art={art}
        cursor={(i) =>
          canSend(i) && armySize(send)
            ? cursorCss(art, 'councilTarget')
            : undefined
        }
        onHover={(i) => {
          setHoverCounty(i);
          setHelp(
            i >= 0
              ? [
                  tr(`council.map.select.${countyId(gd, i)}`),
                  canSend(i) && armySize(send)
                    ? game.counties[i].owner === 'player'
                      ? 'Click to move the troops here'
                      : 'Click to attack'
                    : `Held by ${SIDE_NAME[game.counties[i].owner]}`,
                ]
              : ['']
          );
        }}
        onPick={pickCounty}
      />
      {/* movement arrows (FUN_004316e4): our orders, attacks marching on us, and the planned move */}
      {game.orders.map((o, i) => (
        <MoveArrow
          key={`o${i}`}
          art={art}
          gd={gd}
          from={o.from}
          to={o.to}
          color="#2a6a2a"
          original
        />
      ))}
      {game.battles
        .filter((b) => b.attacker !== 'player')
        .map((b, i) => (
          <MoveArrow
            key={`b${i}`}
            art={art}
            gd={gd}
            from={b.from}
            to={b.county}
            color="#b01010"
          />
        ))}
      {target >= 0 &&
        !game.orders.some((o) => o.from === sel && o.to === target) && (
          <MoveArrow
            art={art}
            gd={gd}
            from={sel}
            to={hoverCounty >= 0 && canSend(hoverCounty) ? hoverCounty : target}
            color="#e0b030"
            pulse
          />
        )}
      {/* panel */}
      <ArtImage
        art={art}
        sheet="council"
        src={PANEL_SRC[tab]}
        x={PANEL.x}
        y={PANEL.y}
      />
      {TABS.map((t, i) => (
        <div
          key={t}
          data-testid={`tab-${t}`}
          onClick={() => {
            audio.play(SFX.councilButton);
            setTab(t);
          }}
          {...tip(tr(`council.tabs.${t}`))}
          style={{
            position: 'absolute',
            left: PANEL.x + 5,
            top: PANEL.y + TAB_BANDS[i],
            width: 0x2d,
            height: TAB_BANDS[i + 1] - TAB_BANDS[i],
            cursor: 'pointer',
          }}
        />
      ))}
      <Txt {...P(TITLE.x, TITLE.y)} color={INK}>
        {tab === 'administration'
          ? tr('council.titles.valakia')
          : tr(`council.titles.in.${countyId(gd, sel)}`)}
      </Txt>
      {tab === 'training' && (
        <Training
          art={art}
          gd={gd}
          game={game}
          sel={sel}
          onGame={onGame}
          tip={tip}
        />
      )}
      <Content x={PANEL.x + CONTENT.x} y={PANEL.y + CONTENT.y}>
        {tab === 'movements' && (
          <Movements
            gd={gd}
            game={game}
            sel={sel}
            onGame={onGame}
            target={target}
            setTarget={setMoveTo}
            send={send}
            setSend={setSend}
          />
        )}
        {tab === 'constructions' && (
          <Constructions
            art={art}
            gd={gd}
            game={game}
            sel={sel}
            onGame={onGame}
            minimapSrc={minimap(sel)}
            tip={tip}
          />
        )}
        {tab === 'information' && (
          <Information art={art} gd={gd} game={game} sel={sel} />
        )}
      </Content>
      {/* after the content box, which would otherwise take its clicks */}
      {tab === 'administration' && (
        <Administration
          art={art}
          game={game}
          onUpgrade={clickUpgrade}
          tip={tip}
        />
      )}
      <Txt x={HELP.x} y={HELP.y} color={INK}>
        {help[0] ||
          (battle ? 'A battle awaits!' : 'Press the seal to end the week')}
      </Txt>
      {help[1] && (
        <Txt x={HELP.x} y={HELP.y2} color={INK}>
          {help[1]}
        </Txt>
      )}
      {/* calendar: two sprite labels with the year and week below */}
      <ArtImage
        art={art}
        sheet="council"
        src={DATE.anno.src}
        x={DATE.anno.x}
        y={DATE.anno.y}
      />
      <Txt
        x={DATE.cx - 40}
        y={DATE.yearY}
        w={80}
        align="center"
        cell={CELL.small}
        color={INK}
      >
        {game.year}
      </Txt>
      <ArtImage
        art={art}
        sheet="council"
        src={DATE.week.src}
        x={DATE.week.x}
        y={DATE.week.y}
      />
      <Txt
        x={DATE.cx - 40}
        y={DATE.weekY}
        w={80}
        align="center"
        cell={CELL.small}
        color={INK}
      >
        {game.week}
      </Txt>
      {/* resources: amount and weekly income under each picture; click one to toggle its graph (CTRL + 1..5) */}
      <ArtImage
        art={art}
        sheet="council"
        src={RES_BOX.src}
        x={RES_BOX.x}
        y={RES_BOX.y}
      />
      {RES_KEYS.map((r, i) => {
        const cx = RES_BOX.x + 25 + i * ICON_PITCH;
        return (
          <div
            key={r}
            data-testid={`resource-${r}`}
            {...tip(
              tr(`council.resources.${RES_HELP[r]}`),
              tr('council.resources.toggleGraph')
            )}
            onClick={() =>
              setGraphs((g) => g.map((v, j) => (j === i ? !v : v)))
            }
            style={{
              position: 'absolute',
              left: cx - 19,
              top: RES_BOX.y + 5,
              width: 38,
              height: 78,
              cursor: 'pointer',
            }}
          >
            <Txt
              x={0}
              y={52}
              w={38}
              align="center"
              cell={CELL.small}
              color={INK}
            >
              {r === 'army' ? armyTotal(game) : game.res[r]}
            </Txt>
            {r !== 'army' && (
              <Txt
                x={0}
                y={66}
                w={38}
                align="center"
                cell={CELL.small}
                color={INK}
              >
                +{income[r]}
              </Txt>
            )}
          </div>
        );
      })}
      <Graphs
        history={[
          ...(game.history ?? []),
          { ...game.res, army: armyTotal(game) },
        ]}
        on={graphs}
      />
      <div {...tip(...helpLines(tr('council.seal')))}>
        <ArtButton
          art={art}
          sheet="council"
          x={SEAL.x}
          y={SEAL.y}
          normal={SEAL.normal}
          hover={SEAL.hover}
          sound={SFX.endWeek}
          onClick={() => endTheWeek(false)}
          title="End week"
        />
      </div>
      {message && (
        <Accounts
          art={art}
          message={message}
          onNext={() => {
            audio.play(SFX.councilButton);
            nextMessage();
          }}
        />
      )}
      {!message && battle && !game.outcome && (
        <Dialog>
          <Line color="#fff">Battle for {gd.counties[battle.county].name}</Line>
          <Line color="#fff">
            {battle.attacker === 'player'
              ? 'Our army'
              : battle.attacker === 'sultan'
                ? "The Sultan's army"
                : 'The boyars'}
            , {armySize(battle.attackers)} men, attacks
          </Line>
          <Line color="#fff">
            from {gd.counties[battle.from].name}. {armySize(battle.defenders)}{' '}
            men defend.
          </Line>
          <div style={{ marginTop: 8 }}>
            <Btn onClick={() => go('battle')}>Take command</Btn>{' '}
            <Btn onClick={fightAuto}>Let the captains decide</Btn>
          </div>
        </Dialog>
      )}
      {game.outcome && (
        <Dialog>
          <Line color="#fff">
            {game.outcome === 'won' ? 'Victory!' : 'Defeat'}
          </Line>
          <Txt flow wrap w={CONTENT.w}>
            {game.log[game.log.length - 1]}
          </Txt>
          <div style={{ marginTop: 8 }}>
            <Btn onClick={() => go('menu')}>Main menu</Btn>
          </div>
        </Dialog>
      )}
    </>
  );
}

const centre = (gd: GameData, i: number) => {
  const p = gd.counties[i].piece;
  return { x: MAP.x + p.dx + p.w / 2, y: MAP.y + p.dy + p.h / 2 };
};
/**
 * Our orders use the EXE's arrow sprite for the county pair when it has one (40 pairs). Pairs without one, enemy
 * attacks (red) and the move being planned (gold, pulsing) get a drawn arrow between the county centres.
 */
function MoveArrow({
  art,
  gd,
  from,
  to,
  color,
  pulse,
  original,
}: {
  art: Art;
  gd: GameData;
  from: number;
  to: number;
  color: string;
  pulse?: boolean;
  original?: boolean;
}) {
  const a = centre(gd, from),
    b = centre(gd, to);
  const sprite = original
    ? gd.arrows.find((x) => x.from === from && x.to === to)
    : undefined;
  if (sprite && sprite.dir !== null)
    return (
      <ArtImage
        art={art}
        sheet="council"
        src={rect(ARROW_X[sprite.dir], 0x943, ARROW_X[sprite.dir + 1], 0x95f)}
        x={sprite.x}
        y={sprite.y}
        style={{ pointerEvents: 'none' }}
      />
    );
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const len = Math.hypot(b.x - a.x, b.y - a.y) * 0.7;
  const sx = a.x + (b.x - a.x) * 0.15,
    sy = a.y + (b.y - a.y) * 0.15;
  return (
    <svg
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 640,
        height: 480,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <g
        transform={`translate(${sx} ${sy}) rotate(${(ang * 180) / Math.PI})`}
        opacity={pulse ? 0.85 : 0.75}
      >
        <path
          d={`M0 -2.5 L${len - 9} -2.5 L${len - 9} -7 L${len} 0 L${len - 9} 7 L${len - 9} 2.5 L0 2.5 Z`}
          fill={color}
          stroke="#1a0c04"
          strokeWidth={1.2}
        >
          {pulse && (
            <animate
              attributeName="opacity"
              values="1;0.45;1"
              dur="1.2s"
              repeatCount="indefinite"
            />
          )}
        </path>
      </g>
    </svg>
  );
}

/** Training hotkeys from the help: Swordsmen S, Crossbowmen C, Knights K, Juggernaut J, Catapult T, Cannon N, Spy P. */
const TRAIN_KEYS: Record<string, Kind> = {
  s: 0,
  c: 1,
  k: 3,
  j: 5,
  t: 6,
  n: 7,
  p: 8,
};
const RES_KEYS = ['gold', 'material', 'men', 'food', 'army'] as const;
const ICON_PITCH = 38;
/** Their help (`council.resources.*`): "Available gold and the progress", ... */
const RES_HELP = {
  gold: 'gold',
  material: 'wood',
  men: 'men',
  food: 'food',
  army: 'army',
} as const satisfies Record<(typeof RES_KEYS)[number], string>;
const GRAPH_COLOURS = ['#e0b020', '#c04818', '#2860d0', '#58a030', '#d02020'];
const armyTotal = (g: GameState) =>
  g.counties.reduce(
    (n, c) => n + (c.owner === 'player' ? armySize(c.army) : 0),
    0
  );
/** The event texts are fragments the EXE splices together; join a fragment starting with punctuation to the line before. */
const joinLines = (lines: string[]) =>
  lines.reduce<string[]>((a, l) => {
    if (/^[.,!]/.test(l) && a.length) a[a.length - 1] += l;
    else a.push(l);
    return a;
  }, []);

/** "Graph over the latest progression": the toggled resources over all weeks so far, each scaled to its own range. */
function Graphs({ history, on }: { history: History[]; on: boolean[] }) {
  const { w: W, h: H } = GRAPH;
  const n = history.length;
  const cols = 14,
    rows = 9;
  const line = '#8a7a68';
  return (
    <svg
      data-testid="resource-graph"
      style={{
        position: 'absolute',
        left: GRAPH.x,
        top: GRAPH.y,
        width: W,
        height: H,
        pointerEvents: 'none',
      }}
    >
      {Array.from({ length: cols + 1 }, (_, i) => (
        <line
          key={`v${i}`}
          x1={4 + (i * (W - 8)) / cols}
          x2={4 + (i * (W - 8)) / cols}
          y1={3}
          y2={H - 3}
          stroke={line}
          strokeWidth={1}
        />
      ))}
      {Array.from({ length: rows + 1 }, (_, i) => (
        <line
          key={`h${i}`}
          x1={4}
          x2={W - 4}
          y1={3 + (i * (H - 6)) / rows}
          y2={3 + (i * (H - 6)) / rows}
          stroke={line}
          strokeWidth={1}
        />
      ))}
      {RES_KEYS.map((k, i) => {
        if (!on[i] || n < 2) return null;
        const v = history.map((h) => h[k]);
        const hi = Math.max(1, ...v),
          lo = Math.min(0, ...v);
        const pts = v
          .map(
            (y, j) =>
              `${4 + (j / (n - 1)) * (W - 8)},${H - 3 - ((y - lo) / (hi - lo)) * (H - 6)}`
          )
          .join(' ');
        return (
          <polyline
            key={k}
            points={pts}
            fill="none"
            stroke={GRAPH_COLOURS[i]}
            strokeWidth={1.5}
          />
        );
      })}
    </svg>
  );
}

function CountyHitMap({
  gd,
  art,
  onHover,
  onPick,
  cursor,
}: {
  gd: GameData;
  art: Art;
  onHover: (i: number) => void;
  onPick: (i: number) => void;
  cursor: (i: number) => string | undefined;
}) {
  const [cur, setCur] = useState<string | undefined>();
  const pick = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const s = r.width / 400;
    const x = (e.clientX - r.left) / s,
      y = (e.clientY - r.top) / s;
    for (let i = gd.counties.length - 1; i >= 0; i--) {
      const p = gd.counties[i].piece;
      const lx = Math.floor(x - p.dx),
        ly = Math.floor(y - p.dy);
      if (lx < 0 || ly < 0 || lx >= p.w || ly >= p.h) continue;
      if (
        art
          .crop('council', rect(0, p.y, p.w, p.y + p.h))
          .getContext('2d')!
          .getImageData(lx, ly, 1, 1).data[3] > 0
      )
        return i;
    }
    return -1;
  };
  return (
    <div
      data-testid="province-map"
      data-own-cursor={cur ? '' : undefined}
      style={{
        position: 'absolute',
        left: MAP.x,
        top: MAP.y,
        width: 400,
        height: 220,
        cursor: cur,
      }}
      onMouseMove={(e) => {
        const i = pick(e);
        onHover(i);
        setCur(cursor(i));
      }}
      onMouseLeave={() => onHover(-1)}
      onClick={(e) => {
        const i = pick(e);
        if (i >= 0) onPick(i);
      }}
    />
  );
}

/** Content area: lines of GDI-style text, one 15px cell per line. */
const Content = ({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: CONTENT.w,
      height: CONTENT.h,
      overflow: 'hidden',
    }}
  >
    {children}
  </div>
);
const Line = ({
  children,
  onClick,
  color = INK,
}: {
  children: ReactNode;
  onClick?: () => void;
  color?: string;
}) => (
  <Txt
    flow
    color={color}
    w={CONTENT.w}
    onClick={onClick}
    style={{ height: CELL.normal, overflow: 'hidden' }}
  >
    {children}
  </Txt>
);
const Btn = ({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    onClick={() => {
      audio.play(SFX.councilButton);
      onClick();
    }}
    disabled={disabled}
    style={{
      ...textStyle(CELL.small, disabled ? '#8a7a60' : '#3a2410'),
      lineHeight: '13px',
      background: disabled ? '#b9a98c' : '#d8c49a',
      border: '1px solid #6a4a20',
      borderRadius: 2,
      padding: '1px 5px',
      cursor: disabled ? 'default' : 'pointer',
      margin: '1px',
    }}
  >
    {children}
  </button>
);
/** Weekly and event messages in the original's "Accounts" scroll: the title and text on it, a Next arrow at the bottom. */
function Accounts({
  art,
  message,
  onNext,
}: {
  art: Art;
  message: { title: string; lines: string[] };
  onNext: () => void;
}) {
  const t = ACCOUNTS.text;
  return (
    <div
      data-testid="accounts"
      style={{
        position: 'absolute',
        left: ACCOUNTS.x,
        top: ACCOUNTS.y,
        width: ACCOUNTS.src.w,
        height: ACCOUNTS.src.h,
      }}
    >
      <ArtImage art={art} sheet="council" src={ACCOUNTS.src} />
      <div style={{ position: 'absolute', left: t.x, top: t.y, width: t.w }}>
        <Txt flow wrap w={t.w} color={INK}>
          {message.title}
        </Txt>
        {joinLines(message.lines).map((l, i) => (
          <Txt key={i} flow wrap w={t.w} color={INK}>
            {l}
          </Txt>
        ))}
      </div>
      <div
        data-testid="accounts-next"
        onClick={onNext}
        style={{
          position: 'absolute',
          left: ACCOUNTS.next.x,
          top: ACCOUNTS.next.y,
          width: ACCOUNTS.next.w,
          height: ACCOUNTS.next.h,
          cursor: 'pointer',
        }}
      />
    </div>
  );
}
const Dialog = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      position: 'absolute',
      left: 280,
      top: 230,
      width: 300,
      padding: 10,
      background: '#5a4128ee',
      border: '2px solid #c8a050',
      borderRadius: 3,
      textAlign: 'center',
      boxShadow: '0 4px 18px #000a',
    }}
  >
    {children}
  </div>
);

/**
 * Training table cells (FUN_0043904c, called per row from FUN_00435c96): cost at panel x 0x6f and weeks at 0x80
 * (text, row top + 0x0c), then one stack of lines per stat column at x 0x8f + 0x11 * j, bottom at row top + 0x19.
 * A cell with n lines blits n * 3 rows of the line strip in COUNCIL.ART (x 0x1e4..0x1ee, ending at y 0x83d); attack
 * and hp use the red strip (x 0x1f2..0x1fc) for the machines (kind >= 5).
 */
const BAR_COLS = [
  'barAttack',
  'barAccuracy',
  'barDefence',
  'barHp',
  'barSpeed',
  'barRange',
] as const;
const BAR_STRIP_END = 0x83d;
function Bars({
  art,
  x,
  y,
  n,
  red,
}: {
  art: Art;
  x: number;
  y: number;
  n: number;
  red: boolean;
}) {
  if (n <= 0) return null;
  const x0 = red ? 0x1f2 : 0x1e4;
  return (
    <ArtImage
      art={art}
      sheet="council"
      src={rect(x0, BAR_STRIP_END - n * 3, x0 + 10, BAR_STRIP_END)}
      x={x}
      y={y - n * 3}
      style={{ pointerEvents: 'none' }}
    />
  );
}
/**
 * The panel graphic carries the whole grid. The EXE paints the unused rows over with blank parchment from COUNCIL.ART
 * (FUN_00435c96: source (0x136, 0x92c - 30 * unused) to (0x1c9, 0x92c) at panel (0x68, 0x62 + 30 * rows)).
 */
function TableCover({ art, rows }: { art: Art; rows: number }) {
  const unused = 8 - rows;
  if (unused <= 0) return null;
  return (
    <ArtImage
      art={art}
      sheet="council"
      src={rect(0x136, 0x92c - 30 * unused, 0x1c9, 0x92c)}
      x={PANEL.x + 0x68}
      y={PANEL.y + 0x62 + 30 * rows}
      style={{ pointerEvents: 'none' }}
    />
  );
}
/** A county that isn't ours: the whole content area (headers included) is blank (source (0, 0xa6a)-(0xb9, 0xb6c) at (0x38, 0x50)). */
const BLANK_CONTENT = rect(0, 0xa6a, 0xb9, 0xb6c);
/** Unit button greyed out by an hourglass, used while training or when we can't pay: 49x29 per kind at x 0x201, y 0x583 + 29 * kind. */
const hourglassButton = (k: Kind) =>
  rect(0x201, 0x583 + 29 * k, 0x232, 0x583 + 29 * (k + 1));
/** Sand running through the hourglass of a unit in training (FUN_00434725): the frame at (0x48, row top - 1) and two sand strips. */
function Hourglass({
  art,
  x,
  y,
  progress,
}: {
  art: Art;
  x: number;
  y: number;
  progress: number;
}) {
  const sand = Math.max(0, Math.min(7, Math.floor(progress * 7)));
  const at = { pointerEvents: 'none' } as const;
  return (
    <>
      <ArtImage
        art={art}
        sheet="council"
        src={rect(0x221, 0x689, 0x232, 0x6a8)}
        x={x}
        y={y}
        style={at}
      />
      {sand < 7 && (
        <ArtImage
          art={art}
          sheet="council"
          src={rect(0x210, 0x692 + sand, 0x221, 0x699)}
          x={x}
          y={y + 9 + sand}
          style={at}
        />
      )}
      {sand > 0 && (
        <ArtImage
          art={art}
          sheet="council"
          src={rect(0x210, 0x6a3 - sand, 0x221, 0x6a3)}
          x={x}
          y={y + 0x1a - sand}
          style={at}
        />
      )}
    </>
  );
}

function Training({
  art,
  gd,
  game,
  sel,
  onGame,
  tip,
}: {
  art: Art;
  gd: GameData;
  game: GameState;
  sel: number;
  onGame: (s: GameState) => void;
  tip: (a: string, b?: string) => object;
}) {
  const { t: tr } = useTranslation();
  const c = game.counties[sel];
  const u = gd.units;
  if (c.owner !== 'player')
    return (
      <>
        <ArtImage
          art={art}
          sheet="council"
          src={BLANK_CONTENT}
          x={PANEL.x + 0x38}
          y={PANEL.y + 0x50}
          style={{ pointerEvents: 'none' }}
        />
        <Txt x={PANEL.x + 0x55} y={PANEL.y + 0x32} color={INK}>
          {tr('council.conquerFirst')}
        </Txt>
      </>
    );
  const rows = trainable(game);
  const rowY = (i: number) => PANEL.y + 0x62 + i * 30;
  return (
    <>
      <TableCover art={art} rows={rows.length} />
      {STAT_COLS.map((_, j) => (
        <div
          key={j}
          {...tip(tr(`council.stats.${STAT_HELP[j]}`))}
          style={{
            position: 'absolute',
            left: PANEL.x + 0x6a + j * 0x11,
            top: PANEL.y + 0x50,
            width: 15,
            height: 0x12,
          }}
        />
      ))}
      {rows.map((k, i) => {
        const t = c.training[k];
        const busy = !!t || !canTrain(gd, game, sel, k);
        const cost = trainingCost(gd, game, k);
        // the panel shows the column the armament level has moved this unit to (FUN_0043904c reads [type * 2 + level])
        const stat = (col: keyof typeof u) =>
          unitStat(gd, game.armament, col, k);
        return (
          <div key={k}>
            <div
              {...tip(
                t
                  ? tr('council.inProgress')
                  : tr(`council.train.${TRAIN_HELP[k]}`),
                t
                  ? t === 1
                    ? tr('council.clickToCancel')
                    : undefined
                  : `${cost.gold} gold, ${cost.men} men${cost.material ? `, ${cost.material} wood` : ''}`
              )}
            >
              <ArtImage
                art={art}
                sheet="council"
                src={busy ? hourglassButton(k) : unitButton(k, false)}
                x={PANEL.x + 0x38}
                y={rowY(i)}
                onClick={() => {
                  // FUN_00433192: a voice confirms training, cancelling has its own sound
                  const next = toggleTraining(gd, game, sel, k);
                  if (next === game) return;
                  audio.play(
                    t
                      ? [0, 1, 3, 8].includes(k)
                        ? SFX.trainCancel
                        : SFX.trainCancelOther
                      : TRAIN_VOICE[k]
                  );
                  onGame(next);
                }}
              />
            </div>
            {t && (
              <Hourglass
                art={art}
                x={PANEL.x + 0x48}
                y={rowY(i) - 1}
                progress={(t - 1) / stat('buildTime')}
              />
            )}
            {[cost.gold, stat('buildTime')].map((v, j) => (
              <Txt
                key={j}
                x={PANEL.x + 0x6f + j * 0x11}
                y={rowY(i) + 12}
                color={INK}
                style={{ pointerEvents: 'none' }}
              >
                {v}
              </Txt>
            ))}
            {BAR_COLS.map((col, j) => (
              <Bars
                key={col}
                art={art}
                x={PANEL.x + 0x8f + j * 0x11}
                y={rowY(i) + 0x19}
                n={stat(col)}
                red={k >= 5 && (col === 'barAttack' || col === 'barHp')}
              />
            ))}
          </div>
        );
      })}
    </>
  );
}

function ArmyLines({ army }: { army: Army }) {
  const kinds = KINDS.filter((k) => army[k]);
  return (
    <>
      {kinds.length ? (
        kinds.map((k) => (
          <Line key={k}>
            {army[k]} {KIND_NAMES[k]}
          </Line>
        ))
      ) : (
        <Line>No troops</Line>
      )}
    </>
  );
}

function Movements({
  gd,
  game,
  sel,
  onGame,
  target,
  setTarget,
  send,
  setSend,
}: {
  gd: GameData;
  game: GameState;
  sel: number;
  onGame: (s: GameState) => void;
  target: number;
  setTarget: (i: number) => void;
  send: Army;
  setSend: (f: (a: Army) => Army) => void;
}) {
  const c = game.counties[sel];
  if (c.owner !== 'player')
    return (
      <>
        <Line>Select troops and click on a</Line>
        <Line>province to move or attack</Line>
      </>
    );
  const kinds = [...BATTLE_KINDS, 8 as Kind].filter((k) => c.army[k]);
  return (
    <>
      {kinds.map((k) => (
        <div
          key={k}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            height: 17,
          }}
        >
          <span style={textStyle(CELL.normal, INK)}>
            {c.army[k]} {KIND_NAMES[k]}
          </span>
          <span>
            <input
              type="number"
              min={0}
              max={c.army[k]}
              value={send[k] ?? 0}
              onChange={(e) => {
                const v = Math.max(
                  0,
                  Math.min(c.army[k] ?? 0, +e.target.value)
                );
                setSend((cur) => ({ ...cur, [k]: v }));
              }}
              style={{
                width: 34,
                height: 13,
                padding: 0,
                background: '#d8c49a',
                border: '1px solid #6a4a20',
                ...textStyle(CELL.small, '#3a2410'),
              }}
            />
            <Btn onClick={() => setSend((cur) => ({ ...cur, [k]: c.army[k] }))}>
              all
            </Btn>
          </span>
        </div>
      ))}
      {!kinds.length && <Line>No troops</Line>}
      <div style={{ marginTop: 4, ...textStyle(CELL.normal, INK) }}>
        to{' '}
        <select
          value={target}
          onChange={(e) => setTarget(+e.target.value)}
          style={{ ...textStyle(CELL.small, '#3a2410'), height: 17 }}
        >
          {gd.counties[sel].neighbours.map((n) => (
            <option key={n} value={n}>
              {gd.counties[n].name} ({SIDE_NAME[game.counties[n].owner]})
            </option>
          ))}
        </select>
      </div>
      <Btn
        disabled={!armySize(send)}
        onClick={() => {
          onGame(orderMove(gd, game, sel, target, send));
          setSend(() => ({}));
        }}
      >
        {game.counties[target]?.owner === 'player'
          ? 'March'
          : armySize(send) === (send[8] ?? 0)
            ? 'Send spies'
            : 'Attack'}
      </Btn>
      {game.orders.map((o, i) => (
        <Line key={i} onClick={() => onGame(cancelOrder(game, i))}>
          {armySize(o.army)} men to {gd.counties[o.to].name} ✕
        </Line>
      ))}
    </>
  );
}

/**
 * Information (FUN_004375fe and the "About"/"Our spies report" strings): our own counties in full; an enemy county
 * only as far as our spies have reported ("Send a spy first", "This is not known, yet...").
 */
function Information({
  art,
  gd,
  game,
  sel,
}: {
  art: Art;
  gd: GameData;
  game: GameState;
  sel: number;
}) {
  const { t: tr } = useTranslation();
  const c = game.counties[sel];
  const mine = c.owner === 'player';
  const intel = c.intel ?? {};
  const inc = countyIncome(gd, game, sel);
  const list = countyBuildings(gd, game, sel);
  if (!mine && !c.spies && !c.intel)
    return (
      <>
        <Line>{tr(`council.titles.about.${countyId(gd, sel)}`)}</Line>
        <Line>{tr('council.sendSpyFirst')}</Line>
      </>
    );
  return (
    <>
      {!mine && (
        <Line>
          {tr('council.spiesReport')}
          {c.spies ? ` (${c.spies} there)` : ''}
        </Line>
      )}
      {mine || intel.map ? (
        <div style={{ position: 'relative', height: 132 }}>
          <ArtImage art={art} sheet="council" src={minimap(sel)} x={28} y={2} />
        </div>
      ) : (
        <Line>Map: this is not known, yet...</Line>
      )}
      {mine || intel.resources ? (
        <Line>
          Gold {inc.gold} Wood {inc.material} Men {inc.men} Food {inc.food}
        </Line>
      ) : (
        <Line>Income: this is not known, yet...</Line>
      )}
      {mine || intel.army ? (
        <ArmyLines army={c.army} />
      ) : (
        <Line>Army: this is not known, yet...</Line>
      )}
      {mine && c.veterans && armySize(c.veterans) > 0 && (
        <Line>{armySize(c.veterans)} veterans</Line>
      )}
      {mine && (c.health ?? 1) < 1 && (
        <Line>Health of the troops {Math.round((c.health ?? 1) * 100)}%</Line>
      )}
      {mine || intel.buildings ? (
        <Line>
          {list.length
            ? list.map((b) => BUILD_NAMES[b.kind as BuildKind]).join(', ')
            : 'No buildings'}
        </Line>
      ) : (
        <Line>Buildings: not known, yet...</Line>
      )}
    </>
  );
}

/**
 * Administration (FUN_004389be draws it, FUN_00435c41 handles clicks, FUN_004393fe case 4 the help): per track a
 * picture of the current level from COUNCIL.ART, the level as red boxes, and while the level can still go up the
 * price in gold and weeks with the Upgrade button (hotkeys M and C), which an hourglass replaces while it runs.
 */
const ADMIN: Record<
  Track,
  {
    picture: number;
    boxes: { x: number; y: number };
    price: number;
    button: number;
    hourglass: number;
  }
> = {
  armament: {
    picture: 0x5a,
    boxes: { x: 0x94, y: 0x70 },
    price: 0x96,
    button: 0xae,
    hourglass: 0xad,
  },
  architecture: {
    picture: 0xdf,
    boxes: { x: 0x9b, y: 0xf5 },
    price: 0x11b,
    button: 0x133,
    hourglass: 0x132,
  },
};
const UPGRADE_KEYS: Record<string, Track> = {
  m: 'armament',
  c: 'architecture',
};
/** Level pictures, 0x70 x 0x73: armament 1..4 in a row at y 0xbdf and 5 at (0x100,0xc52), architecture at y 0xb6c. */
const levelPicture = (t: Track, n: number) =>
  t === 'armament'
    ? n < 5
      ? rect((n - 1) * 0x70 + 0xb9, 0xbdf, n * 0x70 + 0xb9, 0xc52)
      : rect(0x100, 0xc52, 0x170, 0xcc5)
    : rect(
        Math.min(n - 1, 3) * 0x70 + 0xb9,
        0xb6c,
        Math.min(n, 4) * 0x70 + 0xb9,
        0xbdf
      );
/** FUN_0045db60(panel + 0xab, ..., normal 0x219,0x2f6-0x25f,0x314, pressed 0x219,0x314-0x25f,0x332). */
const UPGRADE_BUTTON = {
  x: 0xab,
  normal: rect(0x219, 0x2f6, 0x25f, 0x314),
  hover: rect(0x219, 0x314, 0x25f, 0x332),
};
/** Level boxes (FUN_0041be50 / FUN_0041bcd0 / FUN_0041bd30 with the colours FUN_0041d150 makes): 6 px, 7 apart. */
const BOX = { red: '#ff0000', gray: '#555555', white: '#ffffff' };

function Administration({
  art,
  game,
  onUpgrade,
  tip,
}: {
  art: Art;
  game: GameState;
  onUpgrade: (t: Track) => void;
  tip: (a: string, b?: string) => object;
}) {
  return (
    <>
      {(['armament', 'architecture'] as const).map((t) => (
        <LevelTrack
          key={t}
          art={art}
          game={game}
          t={t}
          onUpgrade={onUpgrade}
          tip={tip}
        />
      ))}
    </>
  );
}

/** The upgrade buttons' help: "Upgrade level of armament", "... of architecture". */
const UPGRADE_HELP = {
  armament: 'council.admin.upgradeArmament',
  architecture: 'council.admin.upgradeArchitecture',
} as const satisfies Record<Track, string>;

function LevelTrack({
  art,
  game,
  t,
  onUpgrade,
  tip,
}: {
  art: Art;
  game: GameState;
  t: Track;
  onUpgrade: (t: Track) => void;
  tip: (a: string, b?: string) => object;
}) {
  const { t: tr } = useTranslation();
  const [over, setOver] = useState(false);
  const at = ADMIN[t];
  const n = game[t];
  const running = upgrading(game, t);
  const open = n < MAX_LEVEL[t];
  // the hourglass runs out over the weeks: (counter - 1) / weeks of 5 rows of sand (FUN_0043488c)
  const sand = running
    ? Math.trunc(((running - 1) / upgradeWeeks(game, t)) * 5)
    : 0;
  const hx = PANEL.x + 0xc5,
    hy = PANEL.y + at.hourglass;
  return (
    <>
      <div {...tip(tr(`council.admin.${t}`))}>
        <ArtImage
          art={art}
          sheet="council"
          src={levelPicture(t, n)}
          x={PANEL.x + 0x38}
          y={PANEL.y + at.picture}
        />
      </div>
      {Array.from({ length: MAX_LEVEL[t] }, (_, i) => (
        <div
          key={i}
          data-testid={`${t}-box`}
          data-level={i < n ? 'on' : 'off'}
          style={{
            position: 'absolute',
            left: at.boxes.x + i * 7,
            top: at.boxes.y,
            width: 6,
            height: 6,
            boxSizing: 'border-box',
            background: i < n ? BOX.red : undefined,
            borderStyle: 'solid',
            borderWidth: 1,
            borderColor:
              i < n
                ? `${BOX.gray} ${BOX.white} ${BOX.white} ${BOX.gray}`
                : `${BOX.white} ${BOX.gray} ${BOX.gray} ${BOX.white}`,
          }}
        />
      ))}
      {open && (
        <>
          {[upgradeGold(game, t), upgradeWeeks(game, t)].map((v, i) => (
            <Txt
              key={i}
              x={PANEL.x + (i ? 0xd8 : 0xc5) - 15}
              y={PANEL.y + at.price - 7}
              w={30}
              align="center"
              color={INK}
            >
              {v}
            </Txt>
          ))}
          <div
            {...tip(
              running ? tr('council.inProgress') : tr(UPGRADE_HELP[t]),
              canCancelUpgrade(game, t)
                ? tr('council.clickToCancel')
                : undefined
            )}
          >
            <div
              data-testid={`upgrade-${t}`}
              onMouseEnter={() => setOver(true)}
              onMouseLeave={() => setOver(false)}
              onClick={() => onUpgrade(t)}
              style={{
                position: 'absolute',
                left: PANEL.x + UPGRADE_BUTTON.x,
                top: PANEL.y + at.button,
                width: 0x46,
                height: 0x1e,
                cursor:
                  canUpgrade(game, t) || canCancelUpgrade(game, t)
                    ? 'pointer'
                    : undefined,
              }}
            >
              {canUpgrade(game, t) && (
                <ArtImage
                  art={art}
                  sheet="council"
                  src={over ? UPGRADE_BUTTON.hover : UPGRADE_BUTTON.normal}
                />
              )}
            </div>
          </div>
          {running > 0 && (
            <div style={{ pointerEvents: 'none' }}>
              <ArtImage
                art={art}
                sheet="council"
                src={rect(0x221, 0x689, 0x232, 0x6a8)}
                x={hx}
                y={hy}
              />
              <ArtImage
                art={art}
                sheet="council"
                src={rect(0x210, 0x692 + sand, 0x221, 0x699)}
                x={hx}
                y={hy + 9 + sand}
              />
              {sand > 0 && (
                <ArtImage
                  art={art}
                  sheet="council"
                  src={rect(0x210, 0x6a3 - sand, 0x221, 0x6a3)}
                  x={hx}
                  y={hy + 0x1a - sand}
                />
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
