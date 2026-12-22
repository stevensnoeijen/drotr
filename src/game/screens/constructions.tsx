import { useEffect, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { type Rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import {
  HOURGLASS_FRAME,
  HOURGLASS_X,
  HOURGLASS_Y,
  hourglassSandParts,
  kindButton,
  minimapBuilding,
  MODE_BUTTON,
  numberButton,
  previewRect,
} from '../data/building-art';
import type { Building, GameData } from '../data/gamedata';
import type { GameState } from '../campaign/state';
import {
  architectures,
  BUILD_NAMES,
  buildableKinds,
  canCancelConstruction,
  cancelConstruction,
  constructionCost,
  countyBuildings,
  freeSites,
  shortVoice,
  startConstruction,
  upgradeSite,
  type BuildKind,
  type ConstructionOrder,
} from '../campaign/construction';
import { ArtButton } from '../ui/art-button';
import { ArtImage } from '../ui/art-image';
import { CELL, INK, Txt } from '../ui/text';
import { audio, SFX } from '../audio/sounds';

/** The cost numbers under the gold, wood and time icons, 16 pixels apart: a cell narrow enough for 3 digits each. */
const COST_CELL = 10;

/**
 * The council voice when a construction starts (FUN_00433843): build per kind 2/10/6/9, repair per kind
 * 0x17/0x1b/0x19/0x1a, upgrade 0x26 to a fortification and 0x27 to a castle.
 */
const START_VOICE = {
  build: [2, 10, 6, 9],
  repair: [0x17, 0x1b, 0x19, 0x1a],
  upgrade: [0x26, 0x26, 0x26, 0x27],
} as const;
const startVoice = (o: ConstructionOrder) => START_VOICE[o.mode][o.kind];
/** Cancelling a construction in the week it was ordered (FUN_0043579b): repair 0x18, upgrade 0x25, build 0xb. */
const CANCEL_VOICE = { repair: 0x18, upgrade: 0x25, build: 0xb } as const;
const weeksLeft = (w: { weeks: number; total: number }) =>
  Math.max(1, w.total - w.weeks);

/**
 * Whether the Constructions tab shows "Conquer this province first" instead of the minimap: an enemy county until the
 * spies have sent a map of it (FUN_004375fe).
 */
export const constructionsHidden = (c: {
  owner: string;
  intel?: { map?: boolean };
}) => c.owner !== 'player' && !c.intel?.map;
type Mode = 'repair' | 'upgrade' | 'build';
const MODE_KEYS: Record<string, Mode> = {
  r: 'repair',
  u: 'upgrade',
  b: 'build',
};
const MODES: Mode[] = ['repair', 'upgrade', 'build'];
/** The mode buttons' help: "Select repair mode" / "Use minimap to start repairing", ... */
const MODE_HELP = {
  repair: ['council.build.repairMode', 'council.build.repairHint'],
  upgrade: ['council.build.upgradeMode', 'council.build.upgradeHint'],
  build: ['council.build.buildMode', 'council.build.buildHint'],
} as const;
const CLICK_HELP = {
  repair: 'council.build.clickRepair',
  upgrade: 'council.build.clickUpgrade',
  build: 'council.build.clickBuild',
} as const;
/** The building buttons' help: "Build bridge", ... or "Bridges cannot be upgraded", ... */
const KIND_HELP = {
  build: [
    'council.build.buildBridge',
    'council.build.buildTower',
    'council.build.buildFortification',
    'council.build.buildStronghold',
  ],
  upgrade: [
    'council.build.bridgesNoUpgrade',
    'council.build.towersNoUpgrade',
    'council.build.upgradeFortification',
    'council.build.upgradeStronghold',
  ],
} as const;

/** Something on the minimap that a click would repair, upgrade or build. */
interface Target {
  order: ConstructionOrder;
  /** The tiles that take the click. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * What a click on the minimap can act on in this mode (FUN_0042f249): damaged buildings, castles that can become the
 * selected architecture, or the free sites of the selected architecture.
 */
function targetsOf(
  gd: GameData,
  game: GameState,
  county: number,
  mode: Mode,
  kind: BuildKind,
  styles: number[]
): Target[] {
  const { damage } = game.counties[county];
  const list = countyBuildings(gd, game, county);
  if (mode === 'build')
    return freeSites(gd, game, county, kind, styles).map((site) => {
      const order = { ...site, kind, mode };
      const { x, y, src } = minimapBuilding(order, true);
      return { order, x, y, w: src.w, h: src.h };
    });
  return list.flatMap((b: Building, target): Target[] => {
    if (mode === 'repair') {
      if (!damage?.[target]) return [];
      const { x, y, style } = b;
      const order = { kind: b.kind as BuildKind, style, x, y, mode, target };
      return [{ order, x, y, w: b.src[2] - b.src[0], h: b.src[3] - b.src[1] }];
    }
    // a damaged castle can be upgraded too: the upgrade rebuilds it whole
    const site = upgradeSite(gd, b, kind, styles[0]);
    if (!site) return [];
    const order = { ...site, kind, mode, target };
    const { src } = minimapBuilding(order, true);
    return [{ order, x: b.x, y: b.y, w: src.w, h: src.h }];
  });
}

/**
 * The castles drawn lit, by index: the ones the mode can act on, plus the one being upgraded. FUN_004251a9 mode 1 has
 * no job check, so that castle stays lit as its target until the week's rebuild.
 */
export function litCastles(
  orders: ConstructionOrder[],
  work?: ConstructionOrder
): Map<number | undefined, ConstructionOrder> {
  const lit = new Map(orders.map((o) => [o.target, o]));
  if (work?.mode === 'upgrade' && work.target !== undefined)
    lit.set(work.target, work);
  return lit;
}

/**
 * Constructions (FUN_004393fe case 2, FUN_004375fe): choose a building and one of its numbered architectures, see its
 * preview, then click one of the lit places on the county minimap. Buildings stand on the minimap as small pictures
 * (FUN_004251a9); what the current mode can act on is lit up.
 * Enemy counties: the spies' map once they have sent one (the council shows "Conquer this province first" until then).
 */
export function Constructions({
  art,
  gd,
  game,
  sel,
  onGame,
  minimapSrc,
  tip,
  keys = true,
}: {
  art: Art;
  gd: GameData;
  game: GameState;
  sel: number;
  onGame: (s: GameState) => void;
  minimapSrc: Rect;
  tip: (
    a: string,
    b?: string
  ) => { onMouseEnter: () => void; onMouseLeave: () => void };
  /** False while the council ignores the keyboard (paused, or a message waiting). */
  keys?: boolean;
}) {
  const { t: tr } = useTranslation();
  const c = game.counties[sel];
  const [chosen, setMode] = useState<Mode>('build');
  const [picked, setKind] = useState<BuildKind>(0);
  const [number, setNumber] = useState(0);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const mine = c.owner === 'player';
  // a job under way keeps its mode on show: the other modes wait until it is done (FUN_0043579b)
  const work = c.construction;
  const mode = work ? work.mode : chosen;

  // R, U and B press the mode buttons; a button that is not on show (current mode, job under way) has no key
  useEffect(() => {
    if (!keys || work) return;
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement)?.closest?.('input, select')) return;
      const m = MODE_KEYS[e.key.toLowerCase()];
      if (!m || m === mode) return;
      audio.play(SFX.councilButton);
      setMode(m);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [keys, work, mode]);

  // what the architecture level offers; a kind picked earlier stays picked as the level only goes up
  const kinds = buildableKinds(game.architecture);
  const kind = kinds.includes(picked) ? picked : kinds[0];
  const numbers = architectures(gd, kind, game.architecture);
  const button = Math.min(number, numbers.length - 1);
  const list = countyBuildings(gd, game, sel);
  const targets =
    mine && !work ? targetsOf(gd, game, sel, mode, kind, numbers[button]) : [];
  const targetAt = (p: { x: number; y: number } | null) =>
    work || !p
      ? undefined
      : targets.find(
          (t) => p.x >= t.x && p.y >= t.y && p.x < t.x + t.w && p.y < t.y + t.h
        );
  const hovered = targetAt(at);
  const cost = hovered && constructionCost(gd, game, sel, hovered.order);
  const afford = (price: { gold: number; material: number }) =>
    game.res.gold >= price.gold && game.res.material >= price.material;

  // A lit building is drawn instead of the plain one it stands for; lit sites and the one being built come on top.
  const lit = litCastles(
    targets.map((t) => t.order),
    mine ? work : undefined
  );
  const pictures = [
    ...list.map((b, i) => minimapBuilding(lit.get(i) ?? b, lit.has(i))),
    ...targets
      .filter((t) => t.order.mode === 'build')
      .map((t) => minimapBuilding(t.order, true)),
    ...(mine && mode === 'build' && work?.mode === 'build'
      ? [minimapBuilding(work, true)]
      : []),
  ];

  const tileAt = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const s = r.width / 128;
    return {
      x: Math.floor((e.clientX - r.left) / s),
      y: Math.floor((e.clientY - r.top) / s),
    };
  };
  const mapHelp = tr('council.build.minimap');
  /**
   * Layout of the panel art (content-relative; content starts at panel (0x38,0x50)): cost icons gold/wood/time at the
   * top left, the Repair / Upgrade / Build buttons below them (FUN_00431fc2: panel x 0x38, y 0x78 0x97 0xb6), the
   * building buttons (y 0xd7), the numbered ones (y 0x107), minimap box (55,2) 128x128 (FUN_004375fe draws it at
   * panel (0x6f,0x52)), preview box (105,177) 78x78 (FUN_004393fe hotspot 0xa1,0x101-0xef,0x14f).
   */
  return (
    <div style={{ position: 'relative', width: 184, height: 258 }}>
      {mine && (
        <>
          {cost &&
            [cost.gold, cost.material, cost.weeks].map((v, i) => (
              <Txt
                key={i}
                x={i * 16}
                y={20}
                w={16}
                align="center"
                cell={COST_CELL}
                color="#3a2410"
              >
                {v}
              </Txt>
            ))}
          {/* the current mode has no button: the parchment shows its name faded; while a job runs the hourglass
              takes the place of the other two (FUN_004375fe) */}
          {MODES.map(
            (m, i) =>
              m !== mode &&
              !work && (
                <div
                  key={m}
                  data-testid={`construction-mode-${m}`}
                  {...tip(tr(MODE_HELP[m][0]), tr(MODE_HELP[m][1]))}
                >
                  <ArtButton
                    art={art}
                    sheet="council"
                    x={0}
                    y={40 + i * 31}
                    {...MODE_BUTTON[m]}
                    sound={SFX.councilButton}
                    onClick={() => setMode(m)}
                  />
                </div>
              )
          )}
          {work && (
            <div
              data-testid="construction-progress"
              {...tip(
                canCancelConstruction(work)
                  ? tr('council.clickToCancel')
                  : tr('council.inProgress'),
                weeksLeft(work) === 1
                  ? '1 week left'
                  : `${weeksLeft(work)} weeks left`
              )}
              onClick={() => {
                if (!canCancelConstruction(work)) return;
                audio.play(CANCEL_VOICE[work.mode]);
                onGame(cancelConstruction(game, sel));
              }}
              style={{
                cursor: canCancelConstruction(work) ? 'pointer' : 'default',
              }}
            >
              <ArtImage
                art={art}
                sheet="council"
                src={HOURGLASS_FRAME}
                x={HOURGLASS_X}
                y={HOURGLASS_Y[mode]}
              />
              {hourglassSandParts(work.weeks, work.total).map((p, i) => (
                <ArtImage
                  key={i}
                  art={art}
                  sheet="council"
                  src={p.src}
                  x={HOURGLASS_X}
                  y={HOURGLASS_Y[mode] + p.y}
                />
              ))}
            </div>
          )}
        </>
      )}
      {!mine && (
        <Txt x={0} y={0} w={54} cell={CELL.small} wrap color={INK}>
          {tr('council.spiesReport')}
        </Txt>
      )}
      <div
        data-testid="construction-map"
        style={{
          position: 'absolute',
          left: 55,
          top: 2,
          width: 128,
          height: 128,
          overflow: 'hidden',
          cursor: hovered ? 'pointer' : 'default',
        }}
        onMouseEnter={tip(mapHelp).onMouseEnter}
        onMouseMove={(e) => {
          const p = tileAt(e);
          const t = targetAt(p);
          setAt(p);
          if (t === hovered) return;
          const price = t && constructionCost(gd, game, sel, t.order);
          tip(
            mapHelp,
            price &&
              (afford(price) ? tr(CLICK_HELP[mode]) : 'We cannot afford it')
          ).onMouseEnter();
        }}
        onMouseLeave={() => {
          setAt(null);
          tip('').onMouseLeave();
        }}
        onClick={(e) => {
          const t = targetAt(tileAt(e));
          if (!t) return;
          const price = constructionCost(gd, game, sel, t.order);
          const short = price && shortVoice(game.res, price);
          if (short !== undefined) {
            audio.play(short);
            return;
          }
          const next = startConstruction(gd, game, sel, t.order);
          if (next === game) return;
          audio.play(startVoice(t.order));
          onGame(next);
        }}
      >
        <ArtImage art={art} sheet="council" src={minimapSrc} />
        {pictures.map((p, i) => (
          <ArtImage key={i} art={art} sheet="council" {...p} />
        ))}
      </div>
      {mine && !work && mode !== 'repair' && (
        <>
          {kinds.map((b, i) => (
            <div
              key={b}
              data-testid={`construction-kind-${b}`}
              {...tip(tr(KIND_HELP[mode][b]))}
            >
              <ArtButton
                art={art}
                sheet="council"
                x={8 + i * 45}
                y={135}
                {...kindButton(b)}
                sound={SFX.councilButton}
                onClick={() => {
                  setKind(b);
                  setNumber(0);
                }}
              />
            </div>
          ))}
          {numbers.map((_, i) => (
            <div
              key={i}
              data-testid={`construction-number-${i + 1}`}
              {...tip(tr('council.build.architectures'))}
            >
              <ArtButton
                art={art}
                sheet="council"
                x={14 + Math.floor(i / 3) * 45}
                y={183 + (i % 3) * 22}
                {...numberButton(i)}
                sound={SFX.councilButton}
                onClick={() => setNumber(i)}
              />
            </div>
          ))}
          <div {...tip(tr('council.build.preview'))}>
            <ArtImage
              art={art}
              sheet="council"
              src={previewRect(kind, button)}
              x={105}
              y={177}
            />
          </div>
        </>
      )}
      {/* below the mode buttons: the work in progress */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 136,
          width: mine ? 102 : 184,
        }}
      >
        {mine && work && (
          <>
            <Txt flow wrap w={102} cell={CELL.small} color={INK}>
              {work.mode === 'repair'
                ? 'Repairing'
                : work.mode === 'upgrade'
                  ? 'Upgrading'
                  : 'Building'}{' '}
              a {BUILD_NAMES[work.kind]}:{' '}
              {weeksLeft(work) === 1
                ? '1 week left'
                : `${weeksLeft(work)} weeks left`}
            </Txt>
          </>
        )}
        {!mine &&
          c.intel?.buildings &&
          list.map((b, i) => (
            <Txt key={i} flow w={184} cell={CELL.small} color={INK}>
              {BUILD_NAMES[b.kind as BuildKind]}
              {c.damage?.[i] ? ', damaged' : ''}
            </Txt>
          ))}
      </div>
    </div>
  );
}
