import { Application, Container, Graphics, Rectangle, Texture } from 'pixi.js';
import { createXbrFilter, type XbrFilter } from '~/engine/render/xbr-filter';

import { rect, type Rect } from '~/engine/assets/art-library';
import { bindCameraControls } from '~/engine/camera/camera-controls';
import { Viewport } from '~/engine/camera/viewport';
import { createSystemLoop, createWorld } from '~/engine/ecs/world';
import { Fog } from '~/engine/grid/fog';
import { openGround } from '~/engine/grid/open-ground';
import type { Point } from '~/engine/grid/pathfinding';
import { bindHotkeys } from '~/engine/input/hotkeys';
import { bindKeyChords } from '~/engine/input/key-chords';
import { bindPointerInput } from '~/engine/input/pointer-input';
import { entityAt, selectInBox, selectionBox } from '~/engine/input/selection';
import { createFogLayer } from '~/engine/render/fog-layer';
import {
  createPings,
  drawSelectionBoxes,
  type SelectionBox,
  type ViewRect,
} from '~/engine/render/overlays';
import {
  createSpriteAnimator,
  type AnimatedUnit,
} from '~/engine/render/sprite-animator';
import { createSpritePool } from '~/engine/render/sprite-pool';
import { createTileLayer, rendererBake } from '~/engine/render/tile-layer';
import { createTileOverlay } from '~/engine/render/tile-overlay';
import { alive, Anim, type UnitState } from '~/engine/units/entity';
import { footprintCentre, stanceOf } from '~/engine/units/rules';
import { strikeSystem } from '~/engine/units/strike';
import {
  animationSystem,
  combatSystem,
  movementSystem,
  sideCount,
  targetingSystem,
  type UnitEvent,
} from '~/engine/units/systems';

import { audio, GROUP_ORDER_VOICES, orderVoice, SFX } from '../audio/sounds';
import type { Track } from '../campaign/levels';
import {
  battleFog,
  enemiesOnKnownLand,
  knownAfter,
} from '../campaign/known-land';
import type {
  Army,
  BattleSnapshot,
  BuildingDamage,
  UnitPosition,
} from '../campaign/state';
import {
  conditionPool,
  type Conditions,
  type UnitCondition,
} from '../campaign/unit-condition';
import { assetUrl, mapUrl, type Art } from '../data/assets';
import { minimapRect } from '../data/minimaps';
import type {
  Building,
  GameData,
  Kind,
  UnitSpriteType,
} from '../data/gamedata';
import {
  applyBuildings,
  CELL_GRID,
  CELL_PX,
  decodeMap,
  findGates,
  TILE_GRID,
  TILE_PX,
  tileAt,
  tileSource,
  type CountyMap,
  type Gate,
} from '../formats/map';
import { cursorCss } from '../ui/cursor';
import { gameSpeedFactor } from '../ui/settings';
import {
  createBattlePanel,
  PANEL_HEIGHT,
  PANEL_WIDTH,
  type MinimapView,
} from './battle-panel';
import { createEffects, drawShotSprites, shotSprites } from './battle-effects';
import { combatSound } from './battle-sounds';
import { defendPoint, entryCell as entryCellOf, inward } from './deploy';
import { createEndCountdown, winnerOf } from './end-countdown';
import type { BattleEntity } from './entity';
import {
  fogBorder,
  fogOrBorder,
  fogTilePieces,
  inSight,
  roofFog,
} from './fog-art';
import { foregroundTiles } from './foreground';
import {
  armyCentre,
  garrisonArmy,
  placeArmy,
  placeDefenders,
  type Field,
  type Placement,
} from './garrison';
import { createGates, drawnGateTiles, replan } from './gates';
import { battleKeyChords } from './battle-keys';
import {
  applyCheat,
  bindCheatKeys,
  cheatSample,
  cheatStats,
  createCheatBuffer,
  newCheatState,
  SAMPLE_VOLUME,
  withCheats,
  type CheatId,
} from './cheats';
import {
  applyCommand,
  orderUnits,
  queueOrder,
  runTo,
  type Command,
  MAX_ROUTE_POINTS,
  startRoute,
  type OrderMode,
} from './orders';
import { battleResult, type BattleResult } from './outcome';
import { createPathBudget } from './path-budget';
import { fleeGoal, leaveLosses } from './retreat';
import { createRoofs, findHouses } from './roofs';
import { createSelectionControls, selectModeFor } from './selection-controls';
import { selectionMarker } from './selection-marker';
import { cellsUnder, soldiers } from './selection-groups';
import { createSiege } from './siege';
import { createSiegeSystem } from './siege-ai';
import {
  CORPSE_ANIM_TIME,
  resumedPosition,
  savedBlows,
  takeSnapshot,
} from './snapshot';
import { settleStartSpots } from './start-spots';
import { createStructures } from './structures';
import { battleTerrain, doorwayOn, passableOn, revealSystem } from './terrain';
import {
  anyCanAttack,
  draculaUnitRules,
  STRIKE_RULES,
  unitStats,
} from './unit-rules';
import { teamFlag } from './team-flag';
import { tapIsOrder } from './touch-tap';
import { unitSheets } from './unit-sheets';
import { isVeteran } from './veterans';
import { startingHp } from './wounds';

export type { BattleResult } from './outcome';
export type { Command } from './orders';

export interface BattleSetup {
  county: number;
  from: number;
  /** Side 0 is the player. */
  player: Army;
  enemy: Army;
  playerAttacks: boolean;
  /** Game speed slider, 0..97; 50 = normal. */
  speed: number;
  scrollSpeed: number;
  /** False in the opening battle for Fagaras: there is nowhere to retreat to. */
  canLeave: boolean;
  /** Battle in a county we hold: the land is known, only enemy units are hidden (fog starts at 1, else as kept). */
  ownCounty: boolean;
  /** Our spies' intel level (0..4) in the county; from 3 on, enemies on known land show on the minimap. Default 0. */
  spyLevel?: number;
  /** The county's buildings (the EXE's plus ours) and what earlier battles left of them; default: the EXE's, intact. */
  buildings?: Building[];
  damage?: Record<number, BuildingDamage>;
  /**
   * The wounds and blows each unit brings, per kind in deployment order, for [player, enemy]
   * (`CountyState.conditions`): the defenders' records; attackers arrive fresh.
   */
  conditions?: [Conditions | undefined, Conditions | undefined];
  /** Unit types the armament level has moved to their upgraded stats, on both sides (the EXE's index is per type). */
  upgraded?: Kind[];
  /** The county's battle fog kept from earlier battles and the spies' map (`CountyState.fog`); none: all unexplored. */
  fog?: string;
  /** Where our troops stood when the last battle in this county of ours ended (`CountyState.positions`); defending only. */
  positions?: UnitPosition[];
  /** Resume a saved battle instead of deploying the armies. */
  resume?: BattleSnapshot;
  /**
   * Visiting a county of ours outside battle (FUN_004496c9): no enemy, our troops on their kept `positions`, no end
   * check, and the Council button in the panel. The Council button and a confirmed Leave end it at once, with no
   * losses.
   */
  visit?: boolean;
  /** Places both armies itself instead of the campaign deployment (test scenarios), given the field, the county's buildings and its gates. */
  deploy?: (field: Field, buildings: Building[], gates: Gate[]) => Placement[];
  /** Every gate starts open (test scenarios). */
  gatesOpen?: boolean;
  /** STRONGERSTEEL / BETTERBRICKS typed: raise the campaign's level (none in a test scenario). */
  onRaise?: (track: Track) => void;
  /** PERSIMONSSON typed: show its text over the battle. */
  onCheatText?: () => void;
  /** A click on the status box of the panel (or the F1 help is wanted): the caller shows the help screen. */
  onHelp?: () => void;
}

export interface BattleHandle {
  destroy(): void;
  /** What the Leave order does: has the caller ask, where a retreat is possible. */
  askRetreat(): void;
  retreat(): void;
  command(c: Command): void;
  /** Freezes the battle behind another screen: no simulation, drawing, sounds or input until it is unpaused. */
  setPaused(p: boolean): void;
  /**
   * The PAUSE key holds the battle (the EXE's game mode 3, 0x41d45b). The
   * battle input (FUN_0044ba30), Esc to the main menu included, does not run
   * then.
   */
  keyPaused(): boolean;
  setSettings(speed: number, scroll: number): void;
  /** The Enhanced graphics option: smoothed pixel art at the display's resolution. */
  setEnhancedGraphics(on: boolean): void;
  status(): {
    player: number;
    enemy: number;
    selected: number;
    mode: Command | null;
    /** Orders walk in formation behind one leader (SPACE or the panel toggles it). */
    formation: boolean;
  };
  snapshot(): BattleSnapshot;
}

/**
 * Runs one battle in `host`: loads the county map, deploys (or resumes) the
 * armies, and runs the engine's unit systems with Dracula's rules on top
 * (gates, towers and walls, garrisons, veterans, wounds, retreat). `onEnd`
 * gets the result once one side is gone or the player retreats. The Leave
 * order (0x44cdee) only calls `onAskRetreat`: the caller asks the player, and calls
 * `retreat` on a yes.
 */
export async function startBattle(
  host: HTMLElement,
  art: Art,
  gd: GameData,
  setup: BattleSetup,
  onEnd: (r: BattleResult) => void,
  onAskRetreat: () => void
): Promise<BattleHandle> {
  const app = new Application();
  await app.init({
    resizeTo: host,
    background: '#000',
    antialias: false,
    autoDensity: true,
  });
  host.appendChild(app.canvas);
  const cd = gd.counties[setup.county];
  const [mapBuf, buildingBuf, spriteList] = await Promise.all([
    fetch(mapUrl(cd.map)).then((r) => r.arrayBuffer()),
    fetch(mapUrl('building')).then((r) => r.arrayBuffer()),
    fetch(assetUrl('unit-sprites.json')).then(
      (r) => r.json() as Promise<UnitSpriteType[]>
    ),
  ]);

  // --- The field. Castles, fortifications and towers of this county
  // (FUN_00414790), each stamped intact from BUILDING.MAP: a castle breaks
  // tile by tile, so its state before the battle is up to the hit points
  // its walls, towers and gates kept from earlier battles (FUN_00412110).
  // Bridges have none of those, and stay intact.
  const buildings =
    setup.buildings ?? gd.buildings.filter((b) => b.county === setup.county);
  const map: CountyMap = applyBuildings(
    decodeMap(mapBuf),
    buildingBuf,
    buildings
  );
  const found = findGates(buildingBuf, buildings);
  const structures = createStructures({
    map,
    buildingMap: buildingBuf,
    buildings,
    gates: found,
    damage: setup.damage,
    resume: setup.resume?.structures,
    counts: setup.resume?.damage,
    onChange: () => {
      drawStructures();
      drawGates();
      drawForeground();
      replan(world);
    },
  });
  const passable = passableOn(map);
  const doorway = doorwayOn(map);
  const cheatState = newCheatState();
  const rules = withCheats(draculaUnitRules(battleTerrain(map)), cheatState);
  /** Stats of a unit kind in this battle: the unit tables, with the table cheats in force. */
  const statsOf = (kind: Kind) =>
    cheatStats(
      cheatState,
      unitStats(gd.units, kind, setup.upgraded?.includes(kind))
    );
  const sheets = unitSheets(spriteList);
  const framesOf = (type: number, anim: Anim) =>
    sheets.get(type)?.states[anim].frames ?? 0;
  const world = createWorld<BattleEntity>();

  // --- Layers, bottom to top: terrain, closed houses, what broke of the
  // castle, gates, the shadow of war, units, the castle parts and roofs above
  // them with the shadow of war over the roofs, selection markers, shots and
  // their effects, then click pings. As in the EXE (FUN_0044f530) the shadow
  // of war lies under every sprite: units show only where it is lifted.
  // The map fills the canvas right of the side panel.
  const mapArea = new Container();
  app.stage.addChild(mapArea);
  const camera = new Container();
  mapArea.addChild(camera);
  const tileTexture = (index: number) => {
    const src = tileSource(index);
    return art.texture(
      'battle',
      rect(src.x, src.y, src.x + TILE_PX, src.y + TILE_PX)
    );
  };
  const terrain = createTileLayer({
    columns: TILE_GRID,
    rows: TILE_GRID,
    tilePx: TILE_PX,
    // FUN_0044fe00 draws the same tiles 12x11 at a time.
    chunkTiles: 16,
    texture: (x, y) => tileTexture(tileAt(map, x, y)),
    bake: rendererBake(app.renderer),
  });
  camera.addChild(terrain.view);
  /** The closed houses: their front wall and the ground around them. */
  const houseTiles = createTileOverlay(TILE_PX);
  camera.addChild(houseTiles.view);
  const brokenTiles = createTileOverlay(TILE_PX);
  camera.addChild(brokenTiles.view);
  const gateTiles = createTileOverlay(TILE_PX);
  camera.addChild(gateTiles.view);
  /**
   * Shadow of war, per tile like the EXE's 130x130 byte grid at DAT_007564d3:
   * 2 = unexplored (black, nothing drawn), 1 = land known but enemies hidden,
   * 0 = seen. Starts at 1 in our own county (FUN_0044a4e0), else as the
   * county kept it from earlier battles; our units clear it permanently
   * around them (FUN_00450fa0).
   */
  const fog = battleFog(setup.fog, setup.ownCounty);
  if (setup.resume) fog.load(setup.resume.fog);
  /** The fog of a tile, the border round the map included (fixed for the battle). */
  const fogTile = fogOrBorder(fog, fogBorder(setup.ownCounty, setup.fog));
  /** The solid black of unexplored land, RGB(0,0,0) as the EXE fills it (FUN_0041be50). */
  const black = app.renderer.generateTexture(
    new Graphics().rect(0, 0, TILE_PX, TILE_PX).fill(0x000000)
  );
  const fogLayer = createFogLayer(fog, {
    tilePx: TILE_PX,
    chunkTiles: 16,
    bake: rendererBake(app.renderer, { mipmaps: true }),
    pieces: (x, y) =>
      fogTilePieces(fogTile, x, y).map((p) =>
        p === 'black' ? black : art.texture('battle', p)
      ),
  });
  camera.addChild(fogLayer.view);
  const fogAt = (px: number, py: number) => fog.atPixel(px, py, TILE_PX);
  /**
   * Where a unit is drawn, and picked by the mouse: the middle of its cells.
   * FUN_00454f20 puts a sprite at cell * 20 - anchor (0x7a0f60: 6 for the
   * 32 px sprites, 12 for the 64 px ones), which centres a knight or siege
   * engine on its 2x2 cells, not on the first of them.
   */
  const drawnAt = (e: BattleEntity) => footprintCentre(rules, e);
  const sprites = createSpriteAnimator<BattleEntity & AnimatedUnit>({
    sheet: (type) => sheets.get(type),
    centre: drawnAt,
    decoration: (e) => teamFlag(e.unit),
    texture: (r) => art.texture('battle', r),
    atlasHeight: art.height('battle'),
  });
  camera.addChild(sprites.view);
  /** Walls over the gates and tower battlements, which units pass under. */
  const foreground = createTileOverlay(TILE_PX);
  camera.addChild(foreground.view);
  /** The roofs of the closed houses, which hide who is inside. */
  const roofTiles = createTileOverlay(TILE_PX);
  camera.addChild(roofTiles.view);
  /** The shadow of war over the roofs, as over the ground beside them. */
  const roofFogTiles = createTileOverlay(TILE_PX);
  camera.addChild(roofFogTiles.view);
  const markers = new Graphics();
  camera.addChild(markers);
  const roofs = createRoofs(findHouses(buildingBuf, buildings));
  /** The black fill cut to part of a tile, for the side columns of a roof. */
  const blackCuts = new Map<string, Texture>();
  const blackCut = (r: Rect) => {
    const k = `${r.x},${r.w}`;
    let t = blackCuts.get(k);
    if (!t) {
      t = new Texture({
        source: black.source,
        frame: new Rectangle(r.x, r.y, r.w, r.h),
      });
      blackCuts.set(k, t);
    }
    return t;
  };
  function drawRoofFog() {
    roofFogTiles.set(
      roofFog(
        roofs.closed().flatMap((h) => h.roof),
        fogTile
      ).map(({ x, y, black: fill, src }) => ({
        x,
        y,
        texture: fill ? blackCut(src) : art.texture('battle', src),
      }))
    );
  }
  function drawRoofs() {
    const closed = roofs.closed();
    houseTiles.set(
      closed.flatMap((h) =>
        h.tiles.map((t) => ({ ...t, texture: tileTexture(t.index) }))
      )
    );
    roofTiles.set(
      closed.flatMap((h) =>
        h.roof.map(({ x, y, src }) => ({
          x,
          y,
          texture: art.texture('battle', src),
        }))
      )
    );
    drawRoofFog();
  }
  drawRoofs();
  /** Nobody shows under a roof (it is off where our own men are), and enemies only where the shadow of war is lifted. */
  const isVisible = (e: BattleEntity) =>
    !roofs.covers(e.position!) &&
    (e.unit!.side === 0 || fogAt(e.position!.x, e.position!.y) === Fog.Seen);
  /** Shots in flight and the cannon's muzzle and impact effects, as original sprites. */
  const shots = createSpritePool();
  camera.addChild(shots.view);
  const effects = createEffects();
  const fx = new Graphics();
  camera.addChild(fx);
  const pings = createPings();

  // --- Camera.
  /** The side panel is the original 160x480, scaled to the window height. */
  const panelScale = () => app.screen.height / PANEL_HEIGHT;
  const panelWidth = () => Math.round(PANEL_WIDTH * panelScale());
  const viewSize = () => ({
    width: Math.max(0, app.screen.width - panelWidth()),
    height: app.screen.height,
  });
  const viewport = new Viewport({
    worldWidth: CELL_GRID * CELL_PX,
    worldHeight: CELL_GRID * CELL_PX,
    viewSize,
  });
  /** View position of a world pixel, for positional sound. */
  const playAt = (id: number, x: number, y: number) => {
    const at = viewport.toView({ x, y });
    const v = viewSize();
    audio.playAt(id, at.x, at.y, v.width, v.height);
  };

  // --- Gates. The castle belongs to the defenders.
  const gates = createGates({
    map,
    world,
    found,
    stateOf: (g) => structures.state(g.tiles[0].x, g.tiles[0].y) ?? 0,
    owner: setup.playerAttacks ? 1 : 0,
    resumeOpen:
      setup.resume?.gates ??
      (setup.gatesOpen ? found.map(() => true) : undefined),
    onChange: (i) => {
      drawGates();
      const c = gates.list[i].cells[0];
      playAt(SFX.gate, c.x * CELL_PX, c.y * CELL_PX);
    },
  });
  // Units never stop in a gateway: they would shut it for the rest.
  const gateways = gates.list.flatMap((g) => g.cells.map((c) => ({ ...c })));
  const gatewayKeys = new Set(gateways.map((c) => c.y * CELL_GRID + c.x));
  rules.keepClear = (x, y) => gatewayKeys.has(y * CELL_GRID + x);
  const siege = createSiege({
    world,
    rules,
    structures,
    gates,
    passable,
    doorway,
  });
  /** The tiles that broke since the terrain was baked (FUN_00412110). */
  function drawStructures() {
    brokenTiles.set(
      structures.changed().map((t) => ({ ...t, texture: tileTexture(t.index) }))
    );
  }
  /** Gates are drawn shut, open or broken over the map (FUN_0040f9c0, FUN_004101d0). */
  function drawGates() {
    gateTiles.set(
      gates.list.flatMap((g) =>
        drawnGateTiles(g).map((t) => ({ ...t, texture: tileTexture(t.index) }))
      )
    );
  }
  drawGates();
  /** Castle parts over the units, only on land in sight (FUN_00411500). */
  function drawForeground() {
    foreground.set(
      buildings.flatMap((b) =>
        inSight(foregroundTiles(b, structures.state), fogTile).map(
          ({ x, y, src }) => ({
            x,
            y,
            texture: art.texture(
              'battle',
              rect(src.x, src.y, src.x + TILE_PX, src.y + TILE_PX)
            ),
          })
        )
      )
    );
  }
  drawForeground();

  // --- Armies: attackers enter at the border cell recorded for (county,
  // neighbour), defenders hold the castle courtyard behind its shut gate, or
  // where the last battle here left ours. The open ground counts every gate
  // as open, so a courtyard is part of it.
  const ground = openGround(
    (x, y) =>
      passable(x, y) ||
      gates.list.some((g) => g.cells.some((c) => c.x === x && c.y === y))
  );
  const entryCell = entryCellOf(gd, setup.county, setup.from);
  const attackAt = ground.near(inward(entryCell, 0.08));
  const defendAt = ground.near(defendPoint(buildings, entryCell));
  // Each unit of a kind takes the next record of its kind, in the order the armies are placed in.
  const conditions = conditionPool(setup.conditions);
  const addUnit = (
    kind: Kind,
    side: 0 | 1,
    at: Point,
    hold: boolean,
    kept: UnitCondition = conditions.take(side, kind)
  ) => {
    const stats = statsOf(kind);
    return world.add({
      position: { ...at },
      hold,
      blows: kept.blows ?? 0,
      kind,
      // The training index is also the sprite table index (FUN_00454f20).
      unit: {
        type: kind,
        side,
        dir: side ? 4 : 0,
        frame: 0,
        anim: Anim.Walk,
        animTime: Math.random(),
        moving: false,
      },
      stats,
      health: {
        hp: startingHp(stats.hp, kept.hp),
        max: stats.hp,
      },
    });
  };
  const deploy = (placements: Placement[]) => {
    for (const p of placements) {
      addUnit(
        p.kind,
        p.side,
        {
          x: p.cell.x * CELL_PX + CELL_PX / 2,
          y: p.cell.y * CELL_PX + CELL_PX / 2,
        },
        p.hold
      ).mind = p.mind;
    }
  };
  // A scenario places the armies itself, so the camera starts on where ours ended up.
  let deployedCentre: Point | undefined;
  if (setup.resume) {
    for (const r of setup.resume.units) {
      const e = addUnit(r.kind, r.side, resumedPosition(r), !!r.hold, {
        blows: savedBlows(r),
      });
      e.health!.hp = r.hp;
      e.unit!.dir = r.dir;
      e.mind = r.mind;
    }
    // The bodies lie where they fell, already past their death animation (no
    // death event, so no sound).
    for (const c of setup.resume.corpses ?? []) {
      const e = addUnit(c.kind, c.side, c, false, {});
      e.health!.hp = 0;
      e.dying = -1;
      e.unit!.dir = c.dir;
      (e.unit as UnitState).anim = Anim.Die;
      e.unit!.animTime = CORPSE_ANIM_TIME;
    }
  } else {
    const field: Field = { map, ground, taken: new Set() };
    const stronghold = {
      county: setup.county,
      buildings,
      camps: cd.camps,
      defendAt,
    };
    const placements: Placement[] = [];
    // A scenario, or kept places, can put our army anywhere on the field: the
    // camera starts on where it ended up.
    let centreOnArmy = false;
    if (setup.deploy) {
      placements.push(...setup.deploy(field, buildings, found));
      centreOnArmy = true;
    } else if (setup.playerAttacks) {
      placements.push(
        ...placeArmy(field, setup.player, 0, attackAt),
        ...garrisonArmy(field, stronghold, setup.enemy, 1)
      );
    } else {
      placements.push(
        ...placeDefenders(field, stronghold, setup.player, setup.positions, 0),
        ...placeArmy(field, setup.enemy, 1, attackAt)
      );
      centreOnArmy = !!setup.positions?.length;
    }
    // Before the battle runs, big units step off towers and wall walks, and
    // every unit off blocked or shared cells (FUN_0044a4e0).
    const settled = settleStartSpots(map, placements);
    deploy(settled);
    if (centreOnArmy) deployedCentre = armyCentre(settled, 0);
  }

  // Start on the player's army, or where the saved battle looked. A visit
  // with no unit of ours starts on the middle of the map (FUN_0044b8d0).
  const noneOfOurs =
    !setup.resume && setup.visit && !Object.values(setup.player).some((n) => n);
  const playerStart = noneOfOurs
    ? { x: CELL_GRID / 2, y: CELL_GRID / 2 }
    : (deployedCentre ?? (setup.playerAttacks ? attackAt : defendAt));
  // The window may still settle after this (the canvas follows its host), so
  // the start view re-centres on resize until the player moves the camera.
  viewport.startOn({ x: playerStart.x * CELL_PX, y: playerStart.y * CELL_PX });
  if (setup.resume) viewport.restore(setup.resume.camera);
  viewport.apply(camera);

  // --- Orders.
  let mode: OrderMode | null = null;
  // Paused by the game menu (set from outside) or by the PAUSE key, as in the original.
  let paused = false;
  let menuPaused = false;
  let keyPaused = false;
  const selected = () =>
    [...world.with('position', 'unit')].filter((e) => e.selected && alive(e));
  /** A visible, living enemy under a world pixel. */
  const enemyAt = (p: Point) =>
    entityAt(
      world.with('position', 'unit'),
      p,
      18,
      (u) => u.unit.side === 1 && alive(u) && isVisible(u),
      drawnAt
    );
  const selection = createSelectionControls({
    units: () => world.with('position', 'unit'),
    cameraCorner: () => {
      const v = viewport.visibleWorld();
      return { x: v.x, y: v.y };
    },
    cameraCentre: () => {
      const v = viewport.visibleWorld();
      return { x: v.x + v.width / 2, y: v.y + v.height / 2 };
    },
    centreOn: (p) => viewport.centreOn(p),
  });
  const command = (c: Command) => {
    if (c === 'leave') {
      askRetreat();
      return;
    }
    const m = applyCommand(c, selected(), (u) => {
      const foes = [...world.with('position', 'unit')].filter(
        (e) => e.unit.side !== u.unit!.side && alive(e)
      );
      const goal = fleeGoal(u, foes);
      if (goal) runTo(u, goal, { map, passable, doorway, keepClear: gateways });
    });
    if (m) mode = m;
  };
  /** The manoeuvre route being set up: cells added with Manoeuvre and a click, walked on Enter. */
  const routePoints: Point[] = [];
  /** A click in the Manoeuvre mode adds one route point (FUN_0045c2a0); the 19th sets off at once. */
  const addRoutePoint = (p: Point): boolean => {
    if (mode !== 'manoeuvre') return false;
    mode = null;
    if (!selected().length) return true;
    routePoints.push({
      x: Math.floor(p.x / CELL_PX),
      y: Math.floor(p.y / CELL_PX),
    });
    pings.add(p.x, p.y, 8, 0x30ffff);
    if (routePoints.length > MAX_ROUTE_POINTS) {
      routePoints.length = MAX_ROUTE_POINTS;
      runRoute();
    }
    return true;
  };
  /** Enter: the selected units walk the route points in turn. */
  const runRoute = () => {
    const sel = selected();
    if (!sel.length || !routePoints.length) return;
    acknowledge(sel);
    startRoute(sel, routePoints, {
      map,
      passable,
      doorway,
      keepClear: gateways,
    });
    routePoints.length = 0;
  };
  /** Backspace: forget the last route point. */
  const dropRoutePoint = () => {
    routePoints.pop();
  };
  /** Ctrl is held: like the Attack mode, siege equipment may attack our own castle. */
  let ctrlHeld = false;
  /** Whether an order at a structure may be at our own: the Attack mode, or Ctrl held. */
  const forced = () => mode === 'attack' || ctrlHeld;
  /** The cell of a structure under a world pixel that the selected units can attack, if its land is known. */
  const structureAt = (p: Point) =>
    fogAt(p.x, p.y) === Fog.Unexplored
      ? undefined
      : siege.aimAt(p, selected(), forced());
  /**
   * Left click on a structure: our own gate opens or shuts with nothing
   * selected, and selected siege equipment attacks an enemy's ("selecting a
   * juggernaut and click on the gate"). A click on one of our units selects.
   */
  const clickStructure = (p: Point) => {
    if (gates.click(p, selected())) return true;
    const ours = entityAt(
      world.with('position', 'unit'),
      p,
      16,
      (u) => u.unit.side === 0 && alive(u),
      drawnAt
    );
    const cell = ours || enemyAt(p) ? undefined : structureAt(p);
    return !!cell && strike(p, cell);
  };
  /** Acknowledgement of an order (FUN_0044b430 / FUN_0044b830): one unit, its type's voice at its position; several, a random voice. */
  const acknowledge = (units: readonly BattleEntity[]) => {
    if (units.length === 1) {
      const { unit, position } = units[0];
      playAt(orderVoice(unit!.type), position!.x, position!.y);
      return;
    }
    audio.play(
      GROUP_ORDER_VOICES[Math.floor(Math.random() * GROUP_ORDER_VOICES.length)]
    );
  };
  /** Orders the selected siege equipment at a structure; false if none of it can get there. */
  const strike = (p: Point, cell: Point) => {
    const sel = selected();
    if (!siege.order(sel, cell, forced())) return false;
    acknowledge(sel);
    mode = null;
    pings.add(p.x, p.y, 8, 0xff3030);
    return true;
  };
  /** Right click: attack the enemy under the cursor ("click on an enemy to attack") or the structure, else walk there (behind one leader with formation walking on). */
  const order = (p: Point, queue = false) => {
    const sel = selected();
    if (!sel.length) return;
    const enemy = enemyAt(p);
    if (queue && (!enemy || anyCanAttack(sel, enemy))) {
      // Shift: after what they are doing (not for structures).
      acknowledge(sel);
      queueOrder(sel, p, enemy, {
        map,
        passable,
        doorway,
        keepClear: gateways,
      });
      mode = null;
      pings.add(p.x, p.y, 8, enemy ? 0xff3030 : 0x30ff30);
      return;
    }
    if (!enemy || !anyCanAttack(sel, enemy)) {
      const cell = structureAt(p);
      if (cell && strike(p, cell)) return;
      // Nobody selected can attack it (a juggernaut sent at soldiers): no order.
      if (enemy || cell) return;
    }
    acknowledge(sel);
    orderUnits(
      sel,
      p,
      enemy,
      mode,
      {
        map,
        passable,
        doorway,
        units: world.with('position', 'unit'),
        keepClear: gateways,
      },
      selection.formation()
    );
    mode = null;
    pings.add(p.x, p.y, 8, enemy ? 0xff3030 : 0x30ff30);
  };

  // --- Input.
  const canvas = app.canvas;
  const box = new Graphics();
  mapArea.addChild(box);
  const toView = (clientX: number, clientY: number) => {
    const r = canvas.getBoundingClientRect();
    return { x: clientX - r.left - panelWidth(), y: clientY - r.top };
  };
  const inView = (p: Point) => {
    const v = viewSize();
    return p.x >= 0 && p.y >= 0 && p.x < v.width && p.y < v.height;
  };
  const toWorld = (p: Point) => viewport.toWorld(p);
  // Edge scrolling like the original (FUN_0044ba30 scrolls when the mouse
  // touches the screen edge), faster nearer the edge. Bound before the
  // pointer input, so a second finger is seen as a pinch before it could
  // start a selection.
  const cameraControls = bindCameraControls(viewport, {
    element: canvas,
    wheelTarget: host,
    toView,
    inView,
    viewSize,
    scrollSpeed: () => 300 + setup.scrollSpeed * 8,
    enabled: () => !paused,
    canEdgeScroll: () => !pointer.dragging(),
  });
  canvas.style.cursor = cursorCss(art, 'battle');
  // The cursor is ours to set: keep Pixi's event system from resetting it.
  app.renderer.events.cursorStyles.default = '';
  /** View position of the mouse while it is over the map. */
  let hoverAt: Point | null = null;
  /** View position of a finger held on a house, which opens it as the mouse does. */
  let heldAt: Point | null = null;
  const updateRoofs = () => {
    const at = heldAt ?? hoverAt;
    const pointer = at && toWorld(at);
    const v = viewport.visibleWorld();
    const centre = rect(
      v.x + v.width / 4,
      v.y + v.height / 4,
      v.x + (v.width * 3) / 4,
      v.y + (v.height * 3) / 4
    );
    if (roofs.update(pointer, world.with('position', 'unit'), centre))
      drawRoofs();
  };
  /**
   * FUN_00451fd0: sword by default; over our own gate with nothing selected,
   * the red arrows to open or shut it; with troops selected, crossed swords
   * over an enemy (the red X if none of them can attack it) and, for siege
   * equipment, over a structure of theirs (or ours, in the Attack mode or
   * with Ctrl held); else the move-target box. Over
   * the panel, the sword at the panel's scale.
   */
  const updateCursor = (p: Point, overMap: boolean) => {
    if (!overMap) {
      canvas.style.cursor = cursorCss(art, 'battle', panelScale());
      return;
    }
    const wp = toWorld(p);
    const c = { x: Math.floor(wp.x / CELL_PX), y: Math.floor(wp.y / CELL_PX) };
    const blocked = !passable(c.x, c.y) && !doorway(c.x, c.y);
    const sel = selected();
    const gate = gates.hover(wp, sel);
    const enemy = enemyAt(wp);
    canvas.style.cursor = cursorCss(
      art,
      gate === 'open'
        ? 'gateOpen'
        : gate === 'close'
          ? 'gateClose'
          : !sel.length
            ? 'battle'
            : (enemy && anyCanAttack(sel, enemy)) || structureAt(wp)
              ? 'attack'
              : enemy || blocked
                ? 'blocked'
                : 'move'
    );
  };
  const pointer = bindPointerInput({
    element: canvas,
    toView,
    inView,
    isPinching: cameraControls.isPinching,
    onHover: (p, overMap) => {
      hoverAt = overMap ? p : null;
      // First the roof, so the cursor knows the enemy it uncovers.
      updateRoofs();
      updateCursor(p, overMap);
    },
    onLeave: () => {
      hoverAt = null;
    },
    onPan: (dx, dy) => viewport.panBy(dx, dy),
    onBox: (r) => {
      box.clear();
      if (r) {
        box
          .rect(r.x, r.y, r.width, r.height)
          .stroke({ color: 0x00ff00, width: 1 });
      }
    },
    onClick: (p) => {
      if (addRoutePoint(toWorld(p))) return true;
      const done = clickStructure(toWorld(p));
      // The arrows flip with the gate, without waiting for the mouse to move.
      updateCursor(p, true);
      return done;
    },
    onTap: (p) => {
      const at = toWorld(p);
      const enemy = enemyAt(at);
      const ours = [...world.with('position', 'unit')].filter(
        (u) => u.unit.side === 0 && alive(u)
      );
      const isOrder = tapIsOrder(at, {
        selected: selected().length > 0,
        ours: ours.map(drawnAt),
        enemy: enemy && drawnAt(enemy),
      });
      if (isOrder) order(at);
      return isOrder;
    },
    onLongPress: (p) => {
      if (!roofs.isHouse(toWorld(p))) return false;
      heldAt = p;
      updateRoofs();
      return true;
    },
    onLongPressEnd: () => {
      heldAt = null;
      updateRoofs();
    },
    onSelect: (a, b, dragged, mods) =>
      selectInBox(
        world.with('position', 'unit'),
        selectionBox(toWorld(a), toWorld(b), dragged),
        (u) => u.unit.side === 0 && alive(u),
        drawnAt,
        selectModeFor(mods)
      ),
    // Double-click one of our units: select all of its kind in view. For a
    // finger that is the whole screen: a tablet held upright shows more than
    // the original's view, and the unit tapped may stand below that.
    onDoubleClick: (p, byTouch) => {
      const under = entityAt(
        soldiers(world.with('position', 'unit')),
        toWorld(p),
        16,
        undefined,
        drawnAt
      );
      if (under?.kind === undefined) return;
      selection.pickKindInView(
        under.kind,
        byTouch ? cellsUnder(viewport.visibleWorld()) : undefined
      );
    },
    onOrder: (p, { queue }) => order(toWorld(p), queue),
  });
  /** Ctrl turns the cursor over our own castle into the attack cursor at once. */
  const onCtrl = (e: KeyboardEvent) => {
    const held =
      e.type === 'keydown' ? e.ctrlKey : e.ctrlKey && e.key !== 'Control';
    if (held === ctrlHeld) return;
    ctrlHeld = held;
    if (hoverAt) updateCursor(hoverAt, true);
  };
  const releaseCtrl = () => {
    ctrlHeld = false;
  };
  window.addEventListener('keydown', onCtrl);
  window.addEventListener('keyup', onCtrl);
  window.addEventListener('blur', releaseCtrl);
  // Panel hotkeys (FUN_0045db60).
  const unbindHotkeys = bindHotkeys(
    {
      w: () => command('walk'),
      a: () => command('attack'),
      s: () => command('stop'),
      g: () => command('guard'),
      p: () => command('patrol'),
      f: () => command('flee'),
      l: () => command('leave'),
      m: () => command('manoeuvre'),
      c: () => command('coward'),
      n: () => command('normal'),
      b: () => command('berserk'),
    },
    () => !paused
  );
  // Selection, control group, camera and formation chords.
  /** Space or the panel's switch flips formation walking, with a click (0x44d519, 0x44d40e). */
  const toggleFormation = () => {
    selection.toggleFormation();
    audio.play(SFX.formationToggle);
  };
  const unbindChords = bindKeyChords(
    {
      ...battleKeyChords({ ...selection, toggleFormation }),
      // Once per press, as the original latches these keys.
      enter: (e) => {
        if (!e.repeat) runRoute();
      },
      backspace: (e) => {
        if (!e.repeat) dropRoutePoint();
      },
    },
    () => !paused
  );

  if (import.meta.env.DEV) {
    // Dev-only hook for checks in the browser console.
    (window as unknown as { __battle: unknown }).__battle = {
      world,
      map,
      passable,
      fog,
      doorway,
      gates,
      roofs,
      structures,
      clickStructure,
      sprites,
      shots,
      /** The side panel's Pixi view; its buttons are labelled (`cmd-council`, ...). */
      get panel() {
        return panel.view;
      },
      /** The panel's status lines. */
      panelText: () => panel.text(),
    };
  }

  // --- Simulation: the engine's unit systems, then Dracula's rules.
  let ended = false;
  let elapsed = setup.resume?.elapsed ?? 0;
  // The battle ends 50 frames after a side is gone, counted in game time
  // while it runs; a retreat ends it at once.
  const countdown = createEndCountdown(onEnd);
  const finish = (winner: 0 | 1, atOnce = false) => {
    if (ended) return;
    ended = true;
    const result = battleResult(
      world,
      winner,
      structures.damage(),
      knownAfter(fog)
    );
    if (atOnce) setTimeout(() => onEnd(result), 0);
    else countdown.start(result);
  };
  const askRetreat = () => {
    if (setup.canLeave && !ended) onAskRetreat();
  };
  /** The Council button of a visit: back at once, with no question (0x44c0b4, FUN_0044f530). */
  const toCouncil = () => finish(0, true);
  const events: UnitEvent[] = [];
  /** Damage to structures, with its sounds: only a hit has a place on the map (FUN_00410eb0). */
  const structureSystem = () => {
    for (const hit of siege.land(events)) {
      if (fogAt(hit.x, hit.y) !== Fog.Seen) continue;
      playAt(SFX.buildingHit, hit.x, hit.y);
      if (hit.destroyed) audio.play(SFX.buildingCollapse);
      if (hit.gateBroken) audio.play(SFX.gateBroken);
    }
  };
  /** Sounds of what the combat step did; fights in unseen land stay quiet. */
  const soundSystem = () => {
    for (const ev of events) {
      const id = combatSound(ev);
      if (id === undefined || fogAt(ev.x, ev.y) !== Fog.Seen) continue;
      playAt(id, ev.x, ev.y);
    }
  };
  // Path searches of all units share one budget per frame, like the original's.
  const pathBudget = createPathBudget();
  const loop = createSystemLoop(world, [
    (w, dt) => targetingSystem(w, rules, dt),
    (_, dt) => pathBudget.refill(dt),
    (w, dt) =>
      strikeSystem(
        w,
        dt,
        rules,
        STRIKE_RULES,
        passable,
        doorway,
        pathBudget,
        Math.random,
        events
      ),
    (w, dt) => movementSystem(w, dt, rules, passable, doorway, pathBudget),
    (w, dt) => combatSystem(w, dt, rules, Math.random, events),
    structureSystem,
    soundSystem,
    // Effects advance one frame per battle tick, so they keep the game's pace.
    (_, dt) => effects.step(dt, events),
    () => {
      events.length = 0;
    },
    (w, dt) =>
      animationSystem(w, dt, rules, framesOf, (e) =>
        sprites.remove(e as BattleEntity & AnimatedUnit)
      ),
    createSiegeSystem({
      gates,
      siege,
      structures,
      buildings,
      map,
      rules,
      passable,
      doorway,
      // A saved battle goes on where it was, and a scenario places its armies on purpose.
      opening: !setup.resume && !setup.deploy,
      // The survey reads the upgraded column of the reach table (FUN_00408640).
      reach: (type) => gd.units.statA[type]?.[1] ?? 0,
    }),
    (w) => revealSystem(w, fog, rules),
  ]);

  // --- Side panel.
  const panel = createBattlePanel({
    texture: (sheet, r) => art.texture(sheet, r),
    minimapRect: minimapRect(setup.county),
    fog,
    canLeave: setup.canLeave,
    onCommand: command,
    onGroup(n, { shift, ctrl }) {
      if (ctrl) selection.assignGroup(n);
      else if (shift) selection.addGroupToSelection(n);
      else selection.recallGroup(n);
    },
    onFormation: () => toggleFormation(),
    onHelp: () => setup.onHelp?.(),
    ...(setup.visit && { onCouncil: toCouncil }),
    onMinimap: (fx, fy) => {
      if (!addRoutePoint(viewport.worldFromFraction(fx, fy)))
        viewport.centreOnFraction(fx, fy);
    },
    onMinimapOrder: (fx, fy) => order(viewport.worldFromFraction(fx, fy)),
    onMinimapTap: (fx, fy) => {
      const at = viewport.worldFromFraction(fx, fy);
      if (addRoutePoint(at)) return;
      if (selected().length) order(at);
      else viewport.centreOn(at);
    },
    onMinimapDrag: (fx, fy) => viewport.centreOnFraction(fx, fy),
    play: (id) => audio.play(id),
  });
  app.stage.addChild(panel.view);
  // The host sees a press before the canvas does, so the panel's hit areas
  // already fit the pointer when Pixi looks what is under it.
  const onPointerKind = (e: PointerEvent) =>
    panel.setTouch(e.pointerType === 'touch');
  host.addEventListener('pointerdown', onPointerKind, true);
  host.addEventListener('pointermove', onPointerKind, true);
  /**
   * The health of the wall, tower or gate tile under the mouse, unless its
   * land is unexplored. Read every frame, so it follows the hits and the
   * scrolling under a still mouse.
   */
  const hoveredStructure = () => {
    if (!hoverAt) return undefined;
    const p = toWorld(hoverAt);
    if (fogAt(p.x, p.y) === Fog.Unexplored) return undefined;
    return structures.health(
      Math.floor(p.x / TILE_PX),
      Math.floor(p.y / TILE_PX)
    );
  };
  const status = () => ({
    player: sideCount(world, 0),
    enemy: sideCount(world, 1),
    selected: selected().length,
    groups: selection.groupInfo(),
    mode,
    formation: selection.formation(),
    structure: hoveredStructure(),
  });
  const WORLD_PX = CELL_GRID * CELL_PX;
  /** The minimap's view of the battle: visible units and the camera, as map fractions. */
  const dotsOnKnownLand = enemiesOnKnownLand(
    setup.ownCounty,
    setup.spyLevel ?? 0
  );
  // A Sultan attack holds those dots back on its opening frame, until the siege AI first runs (0x7a0ee8, FUN_0044af60).
  let openingFrame = !setup.playerAttacks && !setup.resume;
  const minimapView = (): MinimapView => {
    const v = viewport.visibleWorld();
    return {
      units: [...world.with('position', 'unit')]
        .filter(
          (e) =>
            alive(e) &&
            (isVisible(e) ||
              (dotsOnKnownLand &&
                !openingFrame &&
                e.unit.side === 1 &&
                fogAt(e.position.x, e.position.y) === Fog.Known))
        )
        .map((e) => ({
          x: e.position.x / WORLD_PX,
          y: e.position.y / WORLD_PX,
          side: e.unit.side,
        })),
      view: {
        x: v.x / WORLD_PX,
        y: v.y / WORLD_PX,
        width: v.width / WORLD_PX,
        height: v.height / WORLD_PX,
      },
    };
  };
  // Enhanced graphics: the map and the panel are each upscaled by a filter, as
  // their art is drawn at different scales, on a canvas of device pixels.
  let enhanced: { map: XbrFilter; panel: XbrFilter } | null = null;
  let enhancedOn = false;
  const layout = () => {
    viewport.keepCentred();
    panel.view.scale.set(panelScale());
    mapArea.x = panelWidth();
    const resolution = enhancedOn ? window.devicePixelRatio || 1 : 1;
    if (app.renderer.resolution !== resolution)
      app.renderer.resize(app.screen.width, app.screen.height, resolution);
    // The panel's text is drawn smooth at the canvas's own resolution.
    panel.setTextResolution(
      Math.max(1, Math.round(panelScale() * resolution * 4) / 4)
    );
    if (!enhancedOn || !enhanced) return;
    mapArea.filterArea = new Rectangle(
      0,
      0,
      viewSize().width,
      viewSize().height
    );
    enhanced.map.place(
      mapArea.x + viewport.x,
      viewport.y,
      viewport.scale,
      resolution
    );
    enhanced.panel.place(0, 0, panelScale(), resolution);
  };
  layout();

  // --- Drawing.
  const insets = new Map(spriteList.map((t) => [t.type, t.offset]));
  /** The original's corner box over each of our selected units (FUN_00454f20). */
  function* selectedMarkers(): Iterable<SelectionBox> {
    for (const e of world.with('position', 'unit', 'health')) {
      if (!alive(e) || !e.selected || e.unit.side !== 0) continue;
      const sheet = sheets.get(e.unit.type);
      if (!sheet) continue;
      yield selectionMarker({
        centre: drawnAt(e),
        size: sheet.size,
        inset: insets.get(e.unit.type) ?? 0,
        health: e.health.hp / e.health.max,
        mind: stanceOf(e),
        veteran: isVeteran(e),
      });
    }
  }
  /** The world pixels on screen, which cut the markers as the EXE's view does. */
  const markerView = (): ViewRect => {
    const v = viewport.visibleWorld();
    return {
      left: Math.ceil(v.x),
      top: Math.ceil(v.y),
      right: Math.floor(v.x + v.width) - 1,
      bottom: Math.floor(v.y + v.height) - 1,
    };
  };
  const draw = (realSeconds: number) => {
    updateRoofs(); // units walk and the map scrolls under a still mouse
    if (fogLayer.update()) {
      drawForeground();
      drawRoofFog();
    }
    fx.clear();
    // Shots show unless they fly entirely through unexplored land; effects
    // unless they play on it.
    drawShotSprites(
      shots,
      shotSprites(
        [...world.with('projectile')]
          .map((p) => p.projectile)
          .filter(
            (pr) =>
              fogAt(pr.from.x, pr.from.y) !== Fog.Unexplored ||
              fogAt(pr.to.x, pr.to.y) !== Fog.Unexplored
          ),
        effects.list.filter((e) => fogAt(e.x, e.y) !== Fog.Unexplored)
      ),
      (r) => art.texture('battle', r)
    );
    pings.draw(fx, realSeconds);
    sprites.sync(world.with('position', 'unit'), isVisible);
    markers.clear();
    drawSelectionBoxes(markers, selectedMarkers(), markerView());
  };

  // --- Pause and cheats. While the battle is paused, by the PAUSE key or the
  // game menu, letters go to the cheat codes (the window procedure hands them
  // to nobody else then, 0x41d4e4) and the hotkeys stay silent.
  const veil = new Graphics();
  veil.visible = false;
  app.stage.addChild(veil);
  const syncPaused = () => {
    paused = menuPaused || keyPaused;
    veil.visible = keyPaused;
    // No orders, selection or panel buttons while paused.
    canvas.style.pointerEvents = keyPaused ? 'none' : '';
    cameraControls.reset();
  };
  const onPauseKey = (e: KeyboardEvent) => {
    if (e.key !== 'Pause' || ended || menuPaused) return;
    keyPaused = !keyPaused;
    syncPaused();
  };
  addEventListener('keydown', onPauseKey);
  const cheatBuffer = createCheatBuffer();
  const runCheat = (id: CheatId) => {
    const sample = cheatSample(id, cheatState);
    if (sample) audio.playNamed(sample, SAMPLE_VOLUME);
    applyCheat(id, {
      state: cheatState,
      world,
      rules,
      fog,
      events,
      stats: statsOf,
      artilleryHp: gd.units.hp[7][setup.upgraded?.includes(7) ? 1 : 0],
      raise: (track) => setup.onRaise?.(track),
      showText: () => setup.onCheatText?.(),
    });
    draw(0); // the game is paused: show what changed
  };
  const unbindCheats = bindCheatKeys(
    (key) => {
      const id = cheatBuffer.type(key);
      if (id) runCheat(id);
    },
    () => paused && !ended
  );

  app.ticker.add((t) => {
    layout();
    if (keyPaused) {
      veil
        .clear()
        .rect(0, 0, app.screen.width, app.screen.height)
        .fill({ color: 0x000000, alpha: 0.35 });
    }
    cameraControls.update(t.deltaMS); // does nothing while paused
    if (!paused) selection.follow();
    viewport.apply(camera);
    panel.update(status(), minimapView, t.deltaMS / 1000);
    if (paused) return;
    // The game speed slider scales time: 0.5x at 0, 1x at 50, 1.5x at 97.
    const dt = loop.step(t.deltaMS, gameSpeedFactor(setup.speed));
    elapsed += dt;
    if (dt > 0) openingFrame = false;
    draw(t.deltaMS / 1000);
    countdown.tick(dt);
    if (elapsed > 0.5) {
      const winner = winnerOf(
        { player: sideCount(world, 0), enemy: sideCount(world, 1) },
        setup.visit
      );
      if (winner !== undefined) finish(winner);
    }
  });

  return {
    snapshot: () =>
      takeSnapshot({
        county: setup.county,
        visit: setup.visit,
        elapsed,
        world,
        fog,
        camera: viewport.state(),
        gates: gates.opened(),
        structures: structures.save(),
        damage: structures.counts(),
      }),
    status,
    askRetreat,
    retreat: () => {
      if (!setup.canLeave || ended) return;
      // Leaving a visit costs nothing: with no enemies the loss roll is 0 (FUN_004544a0).
      if (setup.visit) return finish(0, true);
      for (const u of leaveLosses(world.with('position', 'unit'), entryCell))
        u.dying = 0;
      finish(1, true);
    },
    command,
    keyPaused: () => keyPaused,
    setPaused: (p) => {
      // Back from the main menu, the end check starts its frames again (FUN_0044a4e0).
      if (menuPaused && !p) countdown.restart();
      menuPaused = p;
      syncPaused();
      pointer.cancel();
      // Hidden behind the main menu: nothing to draw until it comes back.
      if (p) app.stop();
      else app.start();
    },
    setSettings: (speed, scroll) => {
      setup.speed = speed;
      setup.scrollSpeed = scroll;
    },
    setEnhancedGraphics: (on) => {
      enhancedOn = on;
      if (on) enhanced ??= { map: createXbrFilter(), panel: createXbrFilter() };
      mapArea.filters = on ? [enhanced!.map.filter] : [];
      panel.view.filters = on ? [enhanced!.panel.filter] : [];
      layout();
    },
    destroy: () => {
      unbindHotkeys();
      unbindChords();
      unbindCheats();
      removeEventListener('keydown', onPauseKey);
      window.removeEventListener('keydown', onCtrl);
      window.removeEventListener('keyup', onCtrl);
      window.removeEventListener('blur', releaseCtrl);
      host.removeEventListener('pointerdown', onPointerKind, true);
      host.removeEventListener('pointermove', onPointerKind, true);
      pointer.destroy();
      cameraControls.destroy();
      // The layers own their textures (baked terrain, fog); the art
      // library's textures are shared and stay.
      terrain.destroy();
      houseTiles.destroy();
      brokenTiles.destroy();
      gateTiles.destroy();
      sprites.destroy();
      foreground.destroy();
      roofTiles.destroy();
      roofFogTiles.destroy();
      shots.destroy();
      fogLayer.destroy();
      for (const t of blackCuts.values()) t.destroy();
      black.destroy(true);
      panel.destroy();
      enhanced?.map.filter.destroy();
      enhanced?.panel.filter.destroy();
      app.destroy(true, { children: true });
    },
  };
}
