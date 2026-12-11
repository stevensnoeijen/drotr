import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { rect } from '~/engine/assets/art-library';
import { mapUrl, type Art } from '../data/assets';
import type { Building, GameData } from '../data/gamedata';
import {
  applyBuildings,
  decodeMap,
  isBlocked,
  tileSource,
  TILE_GRID,
  TILE_PX,
  type CountyMap,
} from '../formats/map';
import { houseTiles } from '../battle/roofs';
import type { GameState } from '../campaign/state';
import {
  BUILD_NAMES,
  buildPrice,
  buildableKinds,
  buildableStyles,
  canCancelConstruction,
  canPlace,
  cancelConstruction,
  constructionCost,
  countyBuildings,
  startConstruction,
  upgradeStyle,
  type BuildKind,
  type ConstructionOrder,
} from '../campaign/construction';
import { CELL, INK, Txt } from '../ui/text';
import { audio, SFX } from '../audio/sounds';

/** BUILDING.MAP, fetched once for the previews and for checking placements on the county map. */
let buildingMap: Promise<ArrayBuffer> | null = null;
const loadBuildingMap = () =>
  (buildingMap ??= fetch(mapUrl('building')).then((r) => r.arrayBuffer()));
const countyMaps = new Map<string, Promise<ArrayBuffer>>();
const loadCountyMap = (name: string) => {
  let p = countyMaps.get(name);
  if (!p) {
    p = fetch(mapUrl(name)).then((r) => r.arrayBuffer());
    countyMaps.set(name, p);
  }
  return p;
};

/** The county map with every building as it stands now, for placement checks. */
function useCountyMap(gd: GameData, game: GameState, county: number) {
  // The map is kept with the key it was loaded for, so a stale one reads as
  // still loading instead of being cleared from the effect.
  const [loaded, setLoaded] = useState<{ key: string; map: CountyMap } | null>(
    null
  );
  const list = countyBuildings(gd, game, county);
  const key = `${county}:${list.length}`;
  useEffect(() => {
    let live = true;
    Promise.all([
      loadCountyMap(gd.counties[county].map),
      loadBuildingMap(),
    ]).then(([m, b]) => {
      if (live) setLoaded({ key, map: applyBuildings(decodeMap(m), b, list) });
    });
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- reload only when the buildings change, which the key captures
  return loaded?.key === key ? loaded.map : null;
}

/** Draw a BUILDING.MAP template with the battle tiles (variant 0 intact, 1 damaged, 2 ruined). */
function TemplatePreview({
  art,
  src,
  variant = 0,
  size,
  house,
}: {
  art: Art;
  src: number[];
  variant?: number;
  /** The castle drawn, whose houses get their roofs on (none when ruined). */
  house: Pick<Building, 'kind' | 'style' | 'src'>;
  size: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    loadBuildingMap().then((buf) => {
      const c = ref.current;
      if (!live || !c) return;
      const v = new DataView(buf);
      const w = src[2] - src[0],
        h = src[3] - src[1];
      const t = Math.min(size / w, size / h);
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = false;
      const ox = (size - w * t) / 2,
        oy = (size - h * t) / 2;
      const drawTile = (x: number, y: number, idx: number) => {
        const s = tileSource(idx);
        ctx.drawImage(
          art.crop('battle', rect(s.x, s.y, s.x + TILE_PX, s.y + TILE_PX)),
          ox + x * t,
          oy + y * t,
          Math.ceil(t),
          Math.ceil(t)
        );
      };
      for (let x = 0; x < w; x++)
        for (let y = 0; y < h; y++) {
          const idx = v.getUint32(
            (variant * TILE_GRID * TILE_GRID +
              (src[0] + x) * TILE_GRID +
              src[1] +
              y) *
              4,
            true
          );
          drawTile(x, y, idx);
        }
      for (const { x, y, index } of houseTiles(buf, house, variant === 2))
        drawTile(x, y, index);
    });
    return () => {
      live = false;
    };
  }, [art, src, variant, size, house]);
  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      style={{ width: size, height: size, background: '#0004' }}
    />
  );
}

const Line = ({ children }: { children: ReactNode }) => (
  <Txt
    flow
    w={184}
    color={INK}
    style={{ height: CELL.normal, overflow: 'hidden' }}
  >
    {children}
  </Txt>
);
const SmallBtn = ({
  children,
  onClick,
  disabled,
  active,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) => (
  <button
    onClick={onClick}
    disabled={disabled}
    style={{
      font: `${CELL.small - 2}px 'Antqua', serif`,
      color: disabled ? '#8a7a60' : '#3a2410',
      background: active ? '#f0d890' : disabled ? '#b9a98c' : '#d8c49a',
      border: `1px solid ${active ? '#a02010' : '#6a4a20'}`,
      borderRadius: 2,
      padding: '0 4px',
      margin: 1,
      cursor: disabled ? 'default' : 'pointer',
      lineHeight: '13px',
    }}
  >
    {children}
  </button>
);

/**
 * Constructions (FUN_004393fe case 2, FUN_004375fe): choose bridge/tower/fortification/stronghold and an architecture,
 * see its preview, then click on the county minimap to place it. Upgrade and repair act on the buildings listed.
 * Enemy counties: "Conquer this province first", or the spies' map once they have sent one.
 */
/** The mode buttons' help: "Select repair mode" / "Use minimap to start repairing", ... */
const MODE_HELP = {
  repair: ['council.build.repairMode', 'council.build.repairHint'],
  upgrade: ['council.build.upgradeMode', 'council.build.upgradeHint'],
  build: ['council.build.buildMode', 'council.build.buildHint'],
} as const;
/** The building buttons' help: "Build bridge", ... */
const BUILD_HELP = {
  0: 'council.build.buildBridge',
  1: 'council.build.buildTower',
  2: 'council.build.buildFortification',
  3: 'council.build.buildStronghold',
} as const satisfies Record<BuildKind, string>;

export function Constructions({
  art,
  gd,
  game,
  sel,
  onGame,
  minimapSrc,
  tip,
}: {
  art: Art;
  gd: GameData;
  game: GameState;
  sel: number;
  onGame: (s: GameState) => void;
  minimapSrc: ReturnType<typeof rect>;
  tip: (a: string, b?: string) => object;
}) {
  const { t: tr } = useTranslation();
  const c = game.counties[sel];
  // what the architecture level offers; a kind picked earlier stays picked as the level only goes up
  const kinds = buildableKinds(game.architecture);
  const [picked, setKind] = useState<BuildKind>(0);
  const kind = kinds.includes(picked) ? picked : kinds[0];
  const styles = buildableStyles(gd, kind, game.architecture);
  const [styleIdx, setStyleIdx] = useState(0);
  const style = styles[Math.min(styleIdx, styles.length - 1)];
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [hoverB, setHoverB] = useState(-1);
  const [mode, setMode] = useState<'build' | 'upgrade' | 'repair'>('build');
  const map = useCountyMap(gd, game, sel);
  const list = countyBuildings(gd, game, sel);
  const own = gd.buildings.filter((b) => b.county === sel).length;
  const mine = c.owner === 'player';
  if (!mine && !c.intel?.map)
    return (
      <>
        <Line>{tr('council.conquerFirst')}</Line>
        <Line>
          {c.intel ? 'Our spies have not sent' : 'or send a spy to map it.'}
        </Line>
        {c.intel && <Line>a map of it yet.</Line>}
      </>
    );

  const w = style.src[2] - style.src[0],
    h = style.src[3] - style.src[1];
  const blocked = (x: number, y: number) => !map || isBlocked(map, x, y);
  const ok = (x: number, y: number) =>
    !!map && canPlace(gd, game, sel, kind, style.style, x, y, blocked);
  const cost = buildPrice(kind, style.style);
  const afford =
    game.res.gold >= cost.gold && game.res.material >= cost.material;
  const k = c.construction;
  const pick = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const s = r.width / 128;
    return {
      x: Math.floor((e.clientX - r.left) / s - w / 2),
      y: Math.floor((e.clientY - r.top) / s - h / 2),
    };
  };
  const ptr = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const sc = r.width / 128;
    return { x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc };
  };
  const buildingAt = (p: { x: number; y: number }) =>
    list.findIndex(
      (b) =>
        p.x >= b.x &&
        p.y >= b.y &&
        p.x < b.x + b.src[2] - b.src[0] &&
        p.y < b.y + b.src[3] - b.src[1]
    );
  const repairable = (i: number) => !!c.damage?.[i];
  const upgradable = (i: number) =>
    i >= own && !c.damage?.[i] && !!upgradeStyle(gd, list[i]);
  /** The repair or upgrade of building i, if it can have one. */
  const orderFor = (i: number): ConstructionOrder | undefined => {
    const b = list[i];
    const at = { kind: b.kind as BuildKind, x: b.x, y: b.y, target: i };
    if (mode === 'repair' && repairable(i))
      return { ...at, style: b.style, mode: 'repair' };
    if (mode === 'upgrade' && upgradable(i))
      return { ...at, style: upgradeStyle(gd, b)!.style, mode: 'upgrade' };
    return undefined;
  };
  const act = (i: number) => {
    const order = orderFor(i);
    if (order) onGame(startConstruction(gd, game, sel, order));
  };
  const hovered = hoverB >= 0 ? orderFor(hoverB) : undefined;
  const shown =
    hoverB >= 0
      ? mode === 'upgrade' && upgradable(hoverB)
        ? upgradeStyle(gd, list[hoverB])!
        : list[hoverB]
      : undefined;
  const shownCost =
    mode === 'build'
      ? cost
      : hovered && constructionCost(gd, game, sel, hovered);
  /**
   * Layout of the panel art (content-relative; content starts at panel (0x38,0x50)): cost icons gold/wood/time at the
   * top left, the Repair / Upgrade / Build buttons below them, minimap box (55,2) 128x128 (FUN_004375fe draws it at
   * panel (0x6f,0x52)), preview box (105,177) 78x78 (FUN_004393fe hotspot 0xa1,0x101-0xef,0x14f).
   */
  return (
    <div style={{ position: 'relative', width: 184, height: 258 }}>
      {mine && (
        <>
          {(shownCost
            ? [shownCost.gold, shownCost.material, shownCost.weeks]
            : ['', '', '']
          ).map((v, i) => (
            <Txt
              key={i}
              x={i * 16 - 4}
              y={21}
              w={24}
              align="center"
              cell={CELL.small}
              color="#3a2410"
            >
              {v}
            </Txt>
          ))}
          {(['repair', 'upgrade', 'build'] as const).map((m, i) => (
            <div
              key={m}
              {...tip(tr(MODE_HELP[m][0]), tr(MODE_HELP[m][1]))}
              onClick={() => {
                audio.play(SFX.councilButton);
                setMode(m);
              }}
              style={{
                position: 'absolute',
                left: 0,
                top: 41 + i * 31,
                width: 49,
                height: 29,
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
                boxShadow: mode === m ? 'inset 0 0 0 2px #a02010' : undefined,
                borderRadius: 2,
              }}
            >
              <Txt
                flow
                w={49}
                align="center"
                color={mode === m ? '#3a2410' : '#6a5a40'}
                style={{ pointerEvents: 'none' }}
              >
                {m === 'repair'
                  ? 'Repair'
                  : m === 'upgrade'
                    ? 'Upgrade'
                    : 'Build'}
              </Txt>
            </div>
          ))}
        </>
      )}
      {!mine && (
        <Txt x={0} y={0} w={54} cell={CELL.small} wrap color={INK}>
          {tr('council.spiesReport')}
        </Txt>
      )}
      {/* minimap: click to place, upgrade or repair (FUN_004251a9 draws it with the buildings) */}
      <div
        style={{
          position: 'absolute',
          left: 55,
          top: 2,
          width: 128,
          height: 128,
          cursor: mine ? 'crosshair' : 'default',
        }}
        {...tip(
          tr('council.build.minimap'),
          mine
            ? mode === 'build'
              ? 'Click to place the building'
              : 'Click on a building'
            : undefined
        )}
        onMouseMove={(e) => {
          if (!mine) return;
          setHover(pick(e));
          setHoverB(buildingAt(ptr(e)));
        }}
        onMouseLeave={() => {
          setHover(null);
          setHoverB(-1);
        }}
        onClick={(e) => {
          if (!mine || k) return;
          if (mode !== 'build') {
            const i = buildingAt(ptr(e));
            if (i >= 0) act(i);
            return;
          }
          const p = pick(e);
          if (ok(p.x, p.y) && afford)
            onGame(
              startConstruction(gd, game, sel, {
                kind,
                style: style.style,
                x: p.x,
                y: p.y,
                mode: 'build',
              })
            );
        }}
      >
        <canvas
          width={128}
          height={128}
          ref={(cv) => {
            if (!cv) return;
            const ctx = cv.getContext('2d')!;
            ctx.drawImage(art.crop('council', minimapSrc), 0, 0);
          }}
          style={{ position: 'absolute', inset: 0 }}
        />
        {list.map((b, i) => {
          const lit =
            mine &&
            hoverB === i &&
            ((mode === 'repair' && repairable(i)) ||
              (mode === 'upgrade' && upgradable(i)));
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: b.x,
                top: b.y,
                width: b.src[2] - b.src[0],
                height: b.src[3] - b.src[1],
                pointerEvents: 'none',
                border: `1px solid ${c.damage?.[i] ? '#e03020' : i >= own ? '#40e040' : '#f0e0a0'}`,
                background: lit ? '#ffffff60' : undefined,
              }}
            />
          );
        })}
        {k &&
          k.mode === 'build' &&
          (() => {
            const st = gd.styles.find(
              (t) => t.kind === k.kind && t.style === k.style
            )!;
            return (
              <div
                style={{
                  position: 'absolute',
                  left: k.x,
                  top: k.y,
                  width: st.src[2] - st.src[0],
                  height: st.src[3] - st.src[1],
                  border: '1px dashed #40e040',
                  pointerEvents: 'none',
                }}
              />
            );
          })()}
        {mine && mode === 'build' && hover && !k && (
          <div
            style={{
              position: 'absolute',
              left: hover.x,
              top: hover.y,
              width: w,
              height: h,
              background:
                ok(hover.x, hover.y) && afford ? '#40e04080' : '#e0302080',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
      {mine && (
        <span
          {...tip(tr('council.build.preview'))}
          style={{ position: 'absolute', left: 105, top: 177 }}
        >
          {mode === 'build' ? (
            <TemplatePreview
              art={art}
              src={style.src}
              house={style}
              size={78}
            />
          ) : shown ? (
            <TemplatePreview
              art={art}
              src={shown.src}
              house={shown}
              variant={mode === 'repair' ? (c.damage?.[hoverB] ?? 0) : 0}
              size={78}
            />
          ) : null}
        </span>
      )}
      {/* below the mode buttons: what to build (DAT_0046b7dc 1..4) and its architecture, or the work in progress */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 136,
          width: mine ? 102 : 184,
        }}
      >
        {mine && k && (
          <>
            <Txt flow wrap w={102} cell={CELL.small} color={INK}>
              {k.mode === 'repair'
                ? 'Repairing'
                : k.mode === 'upgrade'
                  ? 'Upgrading'
                  : 'Building'}{' '}
              a {BUILD_NAMES[k.kind]}: {k.weeks}/{k.total} weeks
            </Txt>
            {canCancelConstruction(k) && (
              <SmallBtn onClick={() => onGame(cancelConstruction(game, sel))}>
                cancel
              </SmallBtn>
            )}
          </>
        )}
        {mine && !k && mode === 'build' && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {kinds.map((b) => (
                <span key={b} {...tip(tr(BUILD_HELP[b]))}>
                  <SmallBtn
                    active={kind === b}
                    onClick={() => {
                      setKind(b);
                      setStyleIdx(0);
                    }}
                  >
                    {BUILD_NAMES[b] === 'fortification'
                      ? 'fortif.'
                      : BUILD_NAMES[b]}
                  </SmallBtn>
                </span>
              ))}
            </div>
            <span
              {...tip(tr('council.build.architectures'))}
              style={{ display: 'flex', alignItems: 'center' }}
            >
              <SmallBtn
                onClick={() =>
                  setStyleIdx((styleIdx + styles.length - 1) % styles.length)
                }
              >
                ‹
              </SmallBtn>
              <Txt flow w={36} cell={CELL.small} align="center" color={INK}>
                {styleIdx + 1}/{styles.length}
              </Txt>
              <SmallBtn
                onClick={() => setStyleIdx((styleIdx + 1) % styles.length)}
              >
                ›
              </SmallBtn>
            </span>
            {!map ? (
              <Txt flow w={102} cell={CELL.small} color={INK}>
                Surveying the land...
              </Txt>
            ) : (
              !afford && (
                <Txt flow w={102} cell={CELL.small} color={INK}>
                  We cannot afford it
                </Txt>
              )
            )}
          </>
        )}
        {mine && !k && mode !== 'build' && (
          <Txt flow wrap w={102} cell={CELL.small} color={INK}>
            {hoverB >= 0
              ? `${BUILD_NAMES[list[hoverB].kind as BuildKind]}${c.damage?.[hoverB] ? (c.damage[hoverB] === 2 ? ', ruined' : ', damaged') : ''}${mode === 'upgrade' && !upgradable(hoverB) ? (list[hoverB].kind < 2 ? ` (${list[hoverB].kind === 1 ? 'Towers' : 'Bridges'} cannot be upgraded)` : ' (cannot be upgraded)') : ''}`
              : mode === 'repair'
                ? Object.keys(c.damage ?? {}).length
                  ? 'Click a damaged building (red)'
                  : 'Nothing needs repair'
                : 'Click one of our strongholds or fortifications'}
          </Txt>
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
