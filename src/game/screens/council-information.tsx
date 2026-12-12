import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { rect, type Rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData, Kind } from '../data/gamedata';
import { countyIncome, type GameState } from '../campaign/state';
import { countyBuildings, type BuildKind } from '../campaign/construction';
import { buildingCounts, unitCounts } from '../campaign/council-view';
import { intelLevel } from '../campaign/spies';
import { ArtImage } from '../ui/art-image';
import { CELL, INK, Txt } from '../ui/text';
import type { CountyId } from '../i18n';

/**
 * The council's Information tab, as FUN_00437d89 (case 3 of the council draw FUN_00434682) draws it on the panel
 * picture, which carries the four resource pictures and the two boxes. All positions are panel-relative unless noted.
 */
/** "About <county>", "Send a spy first" or "Our spies report", at the panel title's place. */
const TITLE = { x: 0x69, y: 0x32 };
/** The weekly yields, centred under the pictures at *screen* (x, 0xa8): the EXE passes no panel offset here. */
const YIELDS = [
  { res: 'gold', x: 0x5d },
  { res: 'material', x: 0x8c },
  { res: 'food', x: 0xbd },
  { res: 'men', x: 0xee },
] as const;
const YIELD_Y = 0xa8;
/** Unit icons, 4 to a row from (0x48, 0xa4), 0x2a apart and rows 0x2f apart; buildings in one row at y 0x118. */
const UNITS = { x: 0x48, y: 0xa4, dx: 0x2a, dy: 0x2f, perRow: 4 };
const BUILDINGS = { x: 0x48, y: 0x118, dx: 0x2a };
/** An icon's count is centred at the icon's top-left + (0xc, 0x20). */
const COUNT = { dx: 0xc, dy: 0x20 };
/** "This is not known, yet..." centred in the troops box and in the buildings box. */
const UNKNOWN = { x: 0x96, units: 0xa5, buildings: 0x118 };
/** Spy level 0: the portcullis picture from COUNCIL.ART over the whole content area. */
const NO_SPY = { x: 0x38, y: 0x50, src: rect(0, 0xb6c, 0xb9, 0xc6e) };

/**
 * The icon table FUN_00431fc2 fills at 0x750960 (one 0x1a square rect per entry, 0x10 bytes apart): unit kinds 0, 1,
 * 3 and 4 down x 0x1f6 and kinds 5..8 down x 0x210, both from y 0x7a2 (kind 2 gets no entry); the buildings as
 * entries 9..12, in a row at y 0x80a from x 0x1c9. Kind 4 has an icon but no unit of the remake uses it.
 */
const ICON = 0x1a;
const icon = (x: number, y: number) => rect(x, y, x + ICON, y + ICON);
export const UNIT_ICONS: Record<Kind, Rect> = {
  0: icon(0x1f6, 0x7a2),
  1: icon(0x1f6, 0x7bc),
  3: icon(0x1f6, 0x7d6),
  5: icon(0x210, 0x7a2),
  6: icon(0x210, 0x7bc),
  7: icon(0x210, 0x7d6),
  8: icon(0x210, 0x7f0),
};
export const buildingIcon = (k: BuildKind) => icon(0x1c9 + k * ICON, 0x80a);

/**
 * Help hotspots (FUN_004393fe case 3): one per resource picture and one per box. They answer whatever the spy level
 * shows, as the EXE's do.
 */
const HELP_SPOTS = [
  { id: 'gold', r: rect(0x3d, 0x50, 0x61, 0x81) },
  { id: 'material', r: rect(0x6c, 0x50, 0x91, 0x81) },
  { id: 'food', r: rect(0x9d, 0x50, 0xc1, 0x81) },
  { id: 'men', r: rect(0xcd, 0x50, 0xf0, 0x81) },
  { id: 'troops', r: rect(0x38, 0x9a, 0xf0, 0x10b) },
  { id: 'buildings', r: rect(0x38, 0x10e, 0xf0, 0x14f) },
] as const;

/** FUN_0041b9e0 / FUN_0041b8b0: text centred on (x, y), both ways. */
const Centred = ({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) => {
  const w = 0xb8;
  return (
    <Txt
      x={x - w / 2}
      y={y - Math.floor(CELL.normal / 2)}
      w={w}
      align="center"
      color={INK}
      style={{ pointerEvents: 'none' }}
    >
      {children}
    </Txt>
  );
};

/** An icon from COUNCIL.ART with its count centred below it (screen position). */
const CountIcon = ({
  art,
  src,
  count,
  x,
  y,
}: {
  art: Art;
  src: Rect;
  count: number;
  x: number;
  y: number;
}) => (
  <>
    <ArtImage
      art={art}
      sheet="council"
      src={src}
      x={x}
      y={y}
      style={{ pointerEvents: 'none' }}
    />
    <Centred x={x + COUNT.dx} y={y + COUNT.dy}>
      {count}
    </Centred>
  </>
);

/**
 * Our own county in full. Another county's as far as our spies have got (intel level, the EXE's 0x6f1040): 0 only
 * "Send a spy first" and the portcullis; 1 the yields; 2 also the troops; 3 and up also the buildings.
 */
export function Information({
  art,
  gd,
  game,
  sel,
  panel,
  tip,
}: {
  art: Art;
  gd: GameData;
  game: GameState;
  sel: number;
  /** The panel's top-left on screen. */
  panel: { x: number; y: number };
  tip: (a: string, b?: string) => object;
}) {
  const { t: tr } = useTranslation();
  const c = game.counties[sel];
  const mine = c.owner === 'player';
  const level = mine ? 4 : intelLevel(c);
  const at = (x: number, y: number) => ({ x: panel.x + x, y: panel.y + y });
  const inc = countyIncome(gd, game, sel);
  const help = (text: string) =>
    tip(...(text.split('\n') as [string, string?]));
  const helpText = {
    gold: tr('council.info.gold'),
    material: tr('council.info.material'),
    food: tr('council.info.food'),
    men: tr('council.info.men'),
    troops: tr(mine ? 'council.info.ourTroops' : 'council.info.theirTroops'),
    buildings: tr('council.info.buildings'),
  };
  return (
    <>
      <Txt {...at(TITLE.x, TITLE.y)} color={INK}>
        {mine
          ? tr(`council.titles.about.${gd.counties[sel].map as CountyId}`)
          : level
            ? tr('council.spiesReport')
            : tr('council.sendSpyFirst')}
      </Txt>
      {level === 0 && (
        <ArtImage
          art={art}
          sheet="council"
          src={NO_SPY.src}
          {...at(NO_SPY.x, NO_SPY.y)}
          style={{ pointerEvents: 'none' }}
        />
      )}
      {level >= 1 &&
        YIELDS.map(({ res, x }) => (
          <Centred key={res} x={x} y={YIELD_Y}>
            {inc[res]}
          </Centred>
        ))}
      {level >= 2 &&
        unitCounts(c.army).map(({ kind, count }, i) => (
          <CountIcon
            key={kind}
            art={art}
            src={UNIT_ICONS[kind]}
            count={count}
            {...at(
              UNITS.x + (i % UNITS.perRow) * UNITS.dx,
              UNITS.y + Math.floor(i / UNITS.perRow) * UNITS.dy
            )}
          />
        ))}
      {level >= 3 &&
        buildingCounts(countyBuildings(gd, game, sel)).map(
          ({ kind, count }, i) => (
            <CountIcon
              key={kind}
              art={art}
              src={buildingIcon(kind)}
              count={count}
              {...at(BUILDINGS.x + i * BUILDINGS.dx, BUILDINGS.y)}
            />
          )
        )}
      {level === 1 && (
        <Centred {...at(UNKNOWN.x, UNKNOWN.units)}>
          {tr('council.notKnown')}
        </Centred>
      )}
      {(level === 1 || level === 2) && (
        <Centred {...at(UNKNOWN.x, UNKNOWN.buildings)}>
          {tr('council.notKnown')}
        </Centred>
      )}
      {HELP_SPOTS.map(({ id, r }) => (
        <div
          key={id}
          data-testid={`info-${id}`}
          {...help(helpText[id])}
          style={{
            position: 'absolute',
            left: panel.x + r.x,
            top: panel.y + r.y,
            width: r.w,
            height: r.h,
          }}
        />
      ))}
    </>
  );
}
