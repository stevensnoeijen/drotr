import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Screen } from './screen';
import { rect, type Rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import { minimapRect as minimap } from '../data/minimaps';
import { BATTLE_KINDS, type GameData, type Kind } from '../data/gamedata';
import {
  armySize,
  canTrain,
  cancelOrder,
  cancelOrderUnits,
  endWeek,
  orderMove,
  startVisit,
  toggleTraining,
  trainingCost,
  type Army,
  type GameState,
  type History,
  type Side,
} from '../campaign/state';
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
import { graphCurve } from '../campaign/graph-curve';
import { graphSeries, trainable, weeklyIncome } from '../campaign/council-view';
import { loseCaughtSpy } from '../campaign/spies';
import { armyRecords, groupSize } from '../campaign/upkeep';
import { battleMessage } from '../campaign/messages';
import { Constructions, constructionsHidden } from './constructions';
import { Information } from './council-information';
import { HelpScreen } from './help-screen';
import { helpScrolls } from './help-scroll';
import { helpScreenLines } from './help-text';
import { cursorCss } from '../ui/cursor';
import { ArtImage } from '../ui/art-image';
import { Hourglass } from '../ui/hourglass';
import { ArtButton } from '../ui/art-button';
import { CELL, INK, Txt, wrapLines } from '../ui/text';
import { strayed } from '../ui/use-long-press';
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
const HELP_BOX = { x: 0x47, y: 0x17a, w: 0xff - 0x47, h: 0x19f - 0x17a };
/** A second click on the same county within this many milliseconds visits it (FUN_004405d5). */
const DOUBLE_CLICK_MS = 500;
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
/**
 * "Accounts" pop-up with its Next arrow baked in (FUN_004333ae draws it at 0xa0,0x78), the sword-and-shield picture
 * on it at 0xb0,0xa5, and the text column (FUN_0042713f): the title at y 0xaa and a line every 15 pixels below it,
 * all at x 0x13b. Picture and text are popup-relative.
 */
const ACCOUNTS = {
  src: rect(0, 3310, 318, 3545),
  x: 0xa0,
  y: 0x78,
  picture: {
    src: rect(0x1fb, 0xc52, 0x280, 0xcfc),
    x: 0xb0 - 0xa0,
    y: 0xa5 - 0x78,
  },
  text: {
    x: 0x13b - 0xa0,
    y: 0xaa - 0x78,
    lineHeight: 15,
    w: 318 - (0x13b - 0xa0) - 8,
  },
  next: { x: 206, y: 198, w: 90, h: 22 },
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
  selected,
  onSelect,
  speed,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  onGame: (s: GameState) => void;
  paused?: boolean;
  /** The county selected when the council last closed, kept by the parent (the EXE's global 0x5e87bc). */
  selected?: number;
  onSelect?: (county: number) => void;
  /** The Game speed slider, which sets the pace of the help screen's scrolling. */
  speed?: number;
}) {
  const { t: tr } = useTranslation();
  const [tab, setTab] = useState<Tab>('training');
  const firstOwn = game.counties.findIndex((c) => c.owner === 'player');
  const [sel, setSelState] = useState(
    selected ?? (firstOwn >= 0 ? firstOwn : 3)
  );
  const setSel = (i: number) => {
    setSelState(i);
    onSelect?.(i);
  };
  const [hoverCounty, setHoverCounty] = useState(-1);
  const [help, setHelp] = useState<[string, string?]>(['']);
  // The F1 help screen, over everything.
  const [helpOpen, setHelpOpen] = useState(false);
  const helpText = useMemo(
    () => (helpOpen ? helpScreenLines('council') : []),
    [helpOpen]
  );
  // The units picked in the Movements tab, per county, and whether Space and the right click next select all
  // (the flag 0x48eb58) or deselect all.
  const [pick, setPick] = useState<{
    by: Record<number, string[]>;
    selectAll: boolean;
  }>({ by: {}, selectAll: true });
  const [graphs, setGraphs] = useState<boolean[]>([
    true,
    true,
    true,
    true,
    true,
  ]);
  const message = game.messages?.[0];
  const nextMessage = () =>
    onGame({
      ...game,
      counties:
        message?.spyCaught === undefined
          ? game.counties
          : loseCaughtSpy(game.counties, message.spyCaught),
      messages: game.messages?.slice(1),
    });
  const income = weeklyIncome(gd, game);
  const c = game.counties[sel];
  const planning = tab === 'movements' && c.owner === 'player';
  const troops = troopIcons(game, sel, pick.by[sel] ?? []);
  const free = troops.filter((u) => u.state !== 'moving');
  const chosen = troops.filter((u) => u.state === 'selected');
  const sendArmy: Army = {};
  for (const u of chosen) sendArmy[u.kind] = (sendArmy[u.kind] ?? 0) + u.men;
  /**
   * Changes the units picked in this county (FUN_00434d94). After each change the flag of Space and the right click is
   * set again: nothing picked, they next select all; everything picked, they next deselect all.
   */
  const choose = (
    f: (keys: string[], selectAll: boolean) => string[],
    total = free.length
  ) =>
    setPick((p) => {
      const valid = (p.by[sel] ?? []).filter((key) =>
        free.some((u) => troopKey(u) === key)
      );
      const keys = f(valid, p.selectAll);
      return {
        by: { ...p.by, [sel]: keys },
        selectAll: !keys.length
          ? true
          : keys.length >= total
            ? false
            : p.selectAll,
      };
    });
  /** Space and the right click in the troops box: select or deselect all the units not on the march. */
  const pickAll = () =>
    choose((_, selectAll) => (selectAll ? free.map(troopKey) : []));
  /** Backspace: the units picked and those not picked swap. */
  const invertPick = () =>
    choose((keys) => free.map(troopKey).filter((k) => !keys.includes(k)));
  /** A left click (or the mouse held over it) on a unit's icon: picked and free swap, a moving unit is called back. */
  const clickTroop = (u: TroopIcon) => {
    if (u.state !== 'moving') {
      const key = troopKey(u);
      choose((keys) =>
        keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]
      );
      return;
    }
    const next = cancelOrderUnits(game, sel, u.to!, u.kind, u.men);
    if (next === game) return;
    if (!next.orders.some((o) => o.from === sel && o.to === u.to))
      audio.play(SFX.moveArrowGone);
    // the unit comes back in front of its kind, so the units picked move one place along
    choose(
      (keys) => movedAlong(keys, (kind) => (kind === u.kind ? 1 : 0)),
      free.length + 1
    );
    onGame(next);
  };
  /** When troops were last sent with a click on the map. */
  const sentAt = useRef(-Infinity);
  /** A click on a move's arrow calls the whole move back, from whichever county is selected. */
  const cancelMove = (i: number) => {
    // The second click of a double-click that sent the troops can land on the arrow it made.
    if (performance.now() - sentAt.current <= DOUBLE_CLICK_MS) return;
    const { from } = game.orders[i];
    const next = cancelOrder(game, i);
    audio.play(SFX.moveArrowGone);
    const icons = (g: GameState, kind: Kind) =>
      armyRecords(kind, g.counties[from].army[kind] ?? 0);
    setPick((p) => ({
      ...p,
      by: {
        ...p.by,
        [from]: movedAlong(
          p.by[from] ?? [],
          (kind) => icons(next, kind) - icons(game, kind)
        ),
      },
    }));
    // the arrow goes away under the mouse, which then never leaves it
    setHelp(['']);
    lastClick.current = null;
    onGame(next);
  };
  const battle = game.battles[0];
  /** "Select troops and click on a province to move or attack": a neighbouring county can be sent the units picked. */
  const canSend = (i: number) =>
    planning && chosen.length > 0 && gd.counties[sel].neighbours.includes(i);
  /**
   * Visit a county of ours to place its troops (FUN_004496c9), with I or a double-click on it: not while a message
   * or the pending battle's scroll is up, nor once the game is over.
   */
  const visit = (i: number) => {
    if (message || battle || game.outcome) return;
    const next = startVisit(game, i);
    if (next === game) return;
    audio.play(SFX.visitCounty);
    onGame(next);
    go('battle');
  };
  // The last plain click on the map, for the double-click (FUN_004405d5: the same county, 0x75145c, within 500 ms).
  const lastClick = useRef<{ county: number; at: number } | null>(null);
  const pickCounty = (i: number) => {
    // FUN_00434d94 -> FUN_00440107; the click then does not select the county (0x7521c8), nor counts for a double-click
    if (canSend(i)) {
      lastClick.current = null;
      sentAt.current = performance.now();
      audio.play(
        game.counties[i].owner === 'player' ? SFX.troopsMarch : SFX.troopsAttack
      );
      onGame(orderMove(gd, game, sel, i, sendArmy));
      choose(() => []);
      return;
    }
    const now = performance.now();
    const prev = lastClick.current;
    lastClick.current = { county: i, at: now };
    setSel(i);
    if (prev?.county === i && now - prev.at <= DOUBLE_CLICK_MS) {
      lastClick.current = null;
      visit(i);
    }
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
  // Ending the week only updates the resource panel and the graph in place: FUN_0043ebfb queues no Accounts
  // message of its own, so only the week's event and report messages appear.
  const endTheWeek = (sound = true) => {
    if (!battle && !game.outcome && !message) {
      if (sound) audio.play(SFX.endWeek);
      onGame(endWeek(gd, game));
    }
  };
  // keyboard, as listed in the council help (0x46d800 strings)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (paused || (e.target as HTMLElement)?.closest?.('input, select'))
        return;
      const key = e.key.toLowerCase();
      // F1 or H (FUN_0043cc3a tests the H key alone, though the help text says Ctrl+H), not over a message.
      if (!message && (e.key === 'F1' || key === 'h')) {
        e.preventDefault();
        if (!e.repeat) setHelpOpen(true);
        return;
      }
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
        setSel((sel + 1) % 12);
      } else if (key === 'arrowleft' || key === 'arrowup') {
        e.preventDefault();
        setSel((sel + 11) % 12);
      } else if (planning && (key === ' ' || key === 'backspace')) {
        // GetAsyncKeyState(0x20) and (8) in FUN_00434d94
        e.preventDefault();
        if (key === ' ') pickAll();
        else invertPick();
      } else if (key === 'tab') {
        e.preventDefault();
        setTab(TABS[(tabIdx + (e.shiftKey ? 4 : 1)) % 5]);
      } else if (/^[1-5]$/.test(key)) setTab(TABS[+key - 1]);
      else if (key === 'a' && tab !== 'training')
        setTab(TABS[(tabIdx + 4) % 5]);
      else if (key === 'z') setTab(TABS[(tabIdx + 1) % 5]);
      else if (key === 'i') visit(sel);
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
  const tip = (a: string, b?: string) => ({
    onMouseEnter: () => setHelp([a, b]),
    onMouseLeave: () => setHelp(['']),
  });
  // an enemy county's constructions stay hidden until the spies have sent a map
  const hidden = constructionsHidden(game.counties[sel]);
  const conquerFirst =
    (tab === 'constructions' && hidden) ||
    ((tab === 'training' || tab === 'movements') &&
      game.counties[sel].owner !== 'player');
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
          canSend(i) ? cursorCss(art, 'councilTarget') : undefined
        }
        onHover={(i) => {
          setHoverCounty(i);
          setHelp(
            i >= 0
              ? [
                  tr(`council.map.select.${countyId(gd, i)}`),
                  canSend(i)
                    ? game.counties[i].owner === 'player'
                      ? 'Click to move the troops here'
                      : 'Click to attack'
                    : game.counties[i].owner === 'player'
                      ? tr('council.map.visit')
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
          onCancel={() => cancelMove(i)}
          tip={tip(tr('council.clickToCancel'))}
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
      {canSend(hoverCounty) &&
        !game.orders.some((o) => o.from === sel && o.to === hoverCounty) && (
          <MoveArrow
            art={art}
            gd={gd}
            from={sel}
            to={hoverCounty}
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
      {/* the Information tab draws its own title (FUN_00437d89); "Conquer this province first" takes its place */}
      {tab !== 'information' && !conquerFirst && (
        <Txt {...P(TITLE.x, TITLE.y)} color={INK}>
          {tab === 'administration'
            ? tr('council.titles.valakia')
            : tab === 'movements'
              ? tr(`council.titles.from.${countyId(gd, sel)}`)
              : tr(`council.titles.in.${countyId(gd, sel)}`)}
        </Txt>
      )}
      <Content x={PANEL.x + CONTENT.x} y={PANEL.y + CONTENT.y}>
        {tab === 'constructions' && !hidden && (
          <Constructions
            art={art}
            gd={gd}
            game={game}
            sel={sel}
            onGame={onGame}
            minimapSrc={minimap(sel)}
            tip={tip}
            keys={!paused && !message}
          />
        )}
      </Content>
      {tab === 'constructions' && hidden && <ConquerFirst art={art} />}
      {tab === 'movements' && (
        <Movements
          art={art}
          troops={troops}
          own={c.owner === 'player'}
          onTroop={clickTroop}
          onAll={pickAll}
          tip={tip(...helpLines(tr('council.move.troops')))}
        />
      )}
      {/* these panels come after the content box, which would otherwise take their clicks */}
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
      {tab === 'information' && (
        <Information
          art={art}
          gd={gd}
          game={game}
          sel={sel}
          panel={PANEL}
          tip={tip}
        />
      )}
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
      {/* the quick help box: a click opens the help screen (FUN_0043cc3a, (0x47, 0x17a)-(0xff, 0x19f)) */}
      {!message && (
        <div
          data-testid="help-box"
          {...tip(tr('council.quickHelp'), tr('council.helpScreen'))}
          onClick={() => setHelpOpen(true)}
          style={{
            position: 'absolute',
            left: HELP_BOX.x,
            top: HELP_BOX.y,
            width: HELP_BOX.w,
            height: HELP_BOX.h,
            cursor: 'pointer',
          }}
        />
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
      <Graphs history={game.history ?? []} on={graphs} />
      <div {...tip(...helpLines(tr('council.seal')))}>
        <ArtButton
          art={art}
          sheet="council"
          x={SEAL.x}
          y={SEAL.y}
          normal={SEAL.normal}
          hover={SEAL.hover}
          // silent while a message or the battle scroll is up: the click does nothing then
          sound={null}
          onClick={() => endTheWeek()}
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
        <Accounts
          art={art}
          message={battleMessage(gd, battle)}
          onNext={() => {
            audio.play(SFX.councilButton);
            go('battle');
          }}
        />
      )}
      {helpOpen && (
        <HelpScreen
          art={art}
          lines={helpText}
          scroll={helpScrolls.council}
          speed={speed}
          onClose={() => setHelpOpen(false)}
        />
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
 * With `onCancel` a click on the sprite calls it, instead of reaching the county below. That click is ours: the EXE
 * only draws the arrows (FUN_00440207).
 */
function MoveArrow({
  art,
  gd,
  from,
  to,
  color,
  pulse,
  original,
  onCancel,
  tip,
}: {
  art: Art;
  gd: GameData;
  from: number;
  to: number;
  color: string;
  pulse?: boolean;
  original?: boolean;
  onCancel?: () => void;
  tip?: object;
}) {
  const a = centre(gd, from),
    b = centre(gd, to);
  const sprite = original
    ? gd.arrows.find((x) => x.from === from && x.to === to)
    : undefined;
  if (sprite && sprite.dir !== null) {
    const src = rect(
      ARROW_X[sprite.dir],
      0x943,
      ARROW_X[sprite.dir + 1],
      0x95f
    );
    // The upright arrows are half as wide as the others: they take clicks on the same width.
    const w = Math.max(src.w, src.h);
    return (
      <>
        <ArtImage
          art={art}
          sheet="council"
          src={src}
          x={sprite.x}
          y={sprite.y}
          style={{ pointerEvents: 'none' }}
        />
        {onCancel && (
          <div
            data-testid={`order-${from}-${to}`}
            {...tip}
            onClick={onCancel}
            style={{
              position: 'absolute',
              left: sprite.x - (w - src.w) / 2,
              top: sprite.y,
              width: w,
              height: src.h,
              cursor: 'pointer',
            }}
          />
        )}
      </>
    );
  }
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
/**
 * Line colour per resource, in RES_KEYS order. FUN_0041d150 makes the pens and FUN_0041cd60 draws the EXE's series
 * (gold, wood, food, men, army: 0x5e8760..0x5e8780) in yellow, green, brown (0x80,0x40,0), blue and red.
 */
const GRAPH_COLOURS = ['#ffff00', '#00ff00', '#0000ff', '#804000', '#ff0000'];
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

/**
 * "Graph over the latest progression": the toggled resources over the last 20 weeks, newest at the right
 * (FUN_0041cd60 draws the 5 series of the EXE's graph buffer with FUN_0041bed0). Each series is scaled to its own
 * highest point, from 0 at the bottom, as FUN_0041bed0 does (height / max, or flat when everything is 0), and
 * drawn as the EXE's smoothed curve (`graphCurve`).
 */
function Graphs({ history, on }: { history: History[]; on: boolean[] }) {
  const { w: W, h: H } = GRAPH;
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
        if (!on[i]) return null;
        const v = graphSeries(history, k);
        const d = graphCurve(v, { x0: 4, y0: 3, x1: W - 4, y1: H - 3 })
          .map((g) => `M${g.x1},${g.y1}L${g.x2},${g.y2}`)
          .join('');
        return (
          <path
            key={k}
            d={d}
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
/**
 * The scroll's lines. The EXE's texts come already broken where the original breaks them and stay as they are; a
 * line the remake wrote itself (opening, weekly log) that is wider than the column is wrapped at the column.
 */
export const accountsLines = (
  message: { title: string; lines: string[] },
  w: number
) =>
  [message.title, ...joinLines(message.lines)].flatMap((l) =>
    wrapLines(l, CELL.normal, w)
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
      <ArtImage
        art={art}
        sheet="council"
        src={ACCOUNTS.picture.src}
        x={ACCOUNTS.picture.x}
        y={ACCOUNTS.picture.y}
      />
      {accountsLines(message, t.w).map((l, i) => (
        <Txt key={i} x={t.x} y={t.y + i * t.lineHeight} color={INK}>
          {l}
        </Txt>
      ))}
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
/**
 * "Conquer this province first" at panel (0x55,0x32) over the dark castle picture at (0x38,0x50): what the Training
 * tab shows of an enemy county, and the Constructions tab too until the spies have sent a map (FUN_004375fe).
 */
function ConquerFirst({ art, src = BLANK_CONTENT }: { art: Art; src?: Rect }) {
  const { t: tr } = useTranslation();
  return (
    <>
      <ArtImage
        art={art}
        sheet="council"
        src={src}
        x={PANEL.x + 0x38}
        y={PANEL.y + 0x50}
        style={{ pointerEvents: 'none' }}
      />
      <Txt x={PANEL.x + 0x55} y={PANEL.y + 0x32} color={INK}>
        {tr('council.conquerFirst')}
      </Txt>
    </>
  );
}
const BLANK_CONTENT = rect(0, 0xa6a, 0xb9, 0xb6c);
/** Faded (greyed-out) unit button, used while the kind is in training or when gold or men fall short (FUN_00435c96);
 *  the hourglass is drawn over it separately. 49x29 per kind at x 0x201, y 0x583 + 29 * kind. */
const greyedButton = (k: Kind) =>
  rect(0x201, 0x583 + 29 * k, 0x232, 0x583 + 29 * (k + 1));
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
  if (c.owner !== 'player') return <ConquerFirst art={art} />;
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
              data-testid={`train-${k}`}
              data-training={t ?? 0}
              {...tip(
                t
                  ? tr('council.inProgress')
                  : tr(`council.train.${TRAIN_HELP[k]}`),
                t
                  ? t === 1
                    ? tr('council.clickToCancel')
                    : undefined
                  : `${cost.gold} gold, ${cost.men} men`
              )}
            >
              <ArtImage
                art={art}
                sheet="council"
                src={busy ? greyedButton(k) : unitButton(k, false)}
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

/** One unit's icon in the Movements tab: free, picked, or on the march to `to` (0x6f1fe8: 0, 1, 2). */
interface TroopIcon {
  kind: Kind;
  /** The group's number among the icons of its kind. */
  index: number;
  /** The men in the group: a full group, or the rest of the kind. */
  men: number;
  state: 'free' | 'selected' | 'moving';
  to?: number;
}
const TROOP_KINDS: Kind[] = [...BATTLE_KINDS, 8];
const troopKey = (u: { kind: Kind; index: number }) => `${u.kind}:${u.index}`;
/** Troop keys after units came back in front of their kinds, `by` places for each kind. */
const movedAlong = (keys: string[], by: (kind: Kind) => number) =>
  keys.map((key) => {
    const [kind, index] = key.split(':').map(Number) as [Kind, number];
    return troopKey({ kind, index: index + by(kind) });
  });
/** The icons of one kind of `n` men: one per army record, the last holding what is left of a part group. */
function groupIcons(
  kind: Kind,
  n: number,
  state: (index: number) => TroopIcon['state'],
  to?: number
): TroopIcon[] {
  const size = groupSize(kind);
  return Array.from({ length: armyRecords(kind, n) }, (_, index) => ({
    kind,
    index,
    men: Math.min(size, n - size * index),
    state: state(index),
    to,
  }));
}
/**
 * The icons of a county of ours: one per army record (five swordsmen or crossbowmen, one of any other kind), its own
 * troops first and then those of its moves, each by kind. The EXE lists them in the order the units joined the county,
 * kinds mixed (see `DIFFERENCES.md`).
 */
function troopIcons(
  game: GameState,
  county: number,
  picked: string[]
): TroopIcon[] {
  const c = game.counties[county];
  if (c.owner !== 'player') return [];
  const out: TroopIcon[] = [];
  for (const kind of TROOP_KINDS)
    out.push(
      ...groupIcons(kind, c.army[kind] ?? 0, (index) =>
        picked.includes(troopKey({ kind, index })) ? 'selected' : 'free'
      )
    );
  for (const o of game.orders) {
    if (o.from !== county) continue;
    for (const kind of TROOP_KINDS)
      out.push(...groupIcons(kind, o.army[kind] ?? 0, () => 'moving', o.to));
  }
  return out;
}
/**
 * Icon art in COUNCIL.ART, 42x28, row = unit type (FUN_00436fc1): free at x 0x217 from y 0x332, picked at x 0x205
 * from y 0x6a8 (two pixels shorter for spies), moving at x 0x22b from y 0xa6a.
 */
const troopArt = (u: TroopIcon) => {
  const [x, y] =
    u.state === 'free'
      ? [0x217, 0x332]
      : u.state === 'selected'
        ? [0x205, 0x6a8]
        : [0x22b, 0xa6a];
  const top = y + 28 * u.kind;
  const h = u.state === 'selected' && u.kind === 8 ? 26 : 28;
  return rect(x, top, x + 42, top + h);
};
/** A Movements icon at panel (0x3a + col * 0x2a, 0x54 + row * 0x1c), four to a row: here relative to the troops box. */
const TROOP_GRID = { x: 0x3a - 0x38, y: 0x54 - 0x50, dx: 0x2a, dy: 0x1c };
/** How many icons the box shows without scrolling: nine rows. */
const TROOPS_SHOWN = 9 * 4;
/** The county's picture in place of the troops of a county not ours: (0xb9, 0xa6a)-(0x172, 0xb6c). */
const MOVE_CONQUER_FIRST = rect(0xb9, 0xa6a, 0x172, 0xb6c);
/**
 * The Movements tab (FUN_00434d94 clicks, FUN_00436fc1 drawing): a unit's icon is picked and freed by a left click,
 * or by holding the button down while the mouse goes over it, and a moving unit is called back the same way. The
 * right click in the troops box (panel 0x38..0xf0 x 0x50..0x152) selects or deselects all. The box scrolls natively
 * once there are more than nine rows.
 *
 * A finger does the same: a tap picks one, a drag picks the ones it goes over, and a long press, which comes in as a
 * right click, picks all. In a box that scrolls, a drag has to start sideways, as up and down scrolls it.
 */
function Movements({
  art,
  troops,
  own,
  onTroop,
  onAll,
  tip,
}: {
  art: Art;
  troops: TroopIcon[];
  own: boolean;
  onTroop: (u: TroopIcon) => void;
  onAll: () => void;
  tip: object;
}) {
  // The finger on the box: where it went down, and once it drags, the icon it was last over.
  const finger = useRef<{
    x: number;
    y: number;
    dragging: boolean;
    over: number;
  } | null>(null);
  /** The number of the icon at a place on the page, or -1. The box takes all of a drag's events, so it has to look. */
  const iconAt = (box: Element, x: number, y: number) => {
    const at = document.elementFromPoint(x, y);
    return at ? [...box.children].indexOf(at) : -1;
  };
  const scrolls = troops.length > TROOPS_SHOWN;
  const letGo = () => {
    finger.current = null;
  };
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    const f = finger.current;
    if (!f) return;
    const box = e.currentTarget;
    const go = (x: number, y: number) => {
      const n = iconAt(box, x, y);
      if (n !== f.over && n >= 0) onTroop(troops[n]);
      f.over = n;
    };
    if (!f.dragging) {
      if (!strayed(f, { x: e.clientX, y: e.clientY })) return;
      if (scrolls && Math.abs(e.clientY - f.y) >= Math.abs(e.clientX - f.x)) {
        letGo();
        return;
      }
      f.dragging = true;
      // the icon under the finger can go away as it is picked
      box.setPointerCapture(e.pointerId);
      go(f.x, f.y);
    }
    go(e.clientX, e.clientY);
  };
  return (
    <>
      {!own && <ConquerFirst art={art} src={MOVE_CONQUER_FIRST} />}
      <div
        data-testid="troops"
        {...tip}
        onPointerDown={(e) => {
          finger.current =
            e.pointerType === 'touch' && e.isPrimary
              ? { x: e.clientX, y: e.clientY, dragging: false, over: -1 }
              : null;
        }}
        onPointerMove={drag}
        onPointerUp={(e) => {
          const f = finger.current;
          letGo();
          if (!f || f.dragging) return;
          const n = iconAt(e.currentTarget, f.x, f.y);
          if (n >= 0) onTroop(troops[n]);
        }}
        onPointerCancel={letGo}
        // The tap is dealt with above: browsers drop the click of one that follows a fast drag. No mouse comes after it.
        onTouchEnd={(e) => {
          if (e.cancelable) e.preventDefault();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          letGo();
          if (own) onAll();
        }}
        style={{
          position: 'absolute',
          left: PANEL.x + CONTENT.x,
          top: PANEL.y + CONTENT.y,
          width: CONTENT.w,
          height: CONTENT.h,
          overflowY: 'auto',
          scrollbarWidth: 'thin',
          touchAction: scrolls ? 'pan-y' : 'none',
        }}
      >
        {troops.map((u, n) => (
          <div
            key={`${u.state === 'moving' ? `m${u.to}` : ''}${troopKey(u)}`}
            data-testid={`troop-${u.kind}`}
            data-state={u.state}
            onMouseDown={(e) => {
              if (e.button === 0) onTroop(u);
            }}
            onMouseEnter={(e) => {
              // the button held down while going over icons picks each once (GetAsyncKeyState(1))
              if (e.buttons & 1) onTroop(u);
            }}
            style={{
              position: 'absolute',
              left: TROOP_GRID.x + (n % 4) * TROOP_GRID.dx,
              top: TROOP_GRID.y + Math.floor(n / 4) * TROOP_GRID.dy,
              width: 42,
              height: 28,
              cursor: 'pointer',
            }}
          >
            <ArtImage
              art={art}
              sheet="council"
              src={troopArt(u)}
              style={{ pointerEvents: 'none' }}
            />
          </div>
        ))}
      </div>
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
