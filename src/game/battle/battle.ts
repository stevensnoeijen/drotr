import {
  Application,
  Container,
  Graphics,
  RenderTexture,
  Sprite,
  Texture,
} from 'pixi.js';

import { rect } from '~/engine/assets/art-library';
import { createSystemLoop, createWorld } from '~/engine/ecs/world';
import { openGround } from '~/engine/grid/open-ground';
import { findPath, type Point } from '~/engine/grid/pathfinding';
import { alive, Anim } from '~/engine/units/entity';
import { isElevated, stanceOf } from '~/engine/units/rules';
import {
  animationSystem,
  combatSystem,
  movementSystem,
  sideCount,
  targetingSystem,
  type UnitEvent,
} from '~/engine/units/systems';

import { audio, GROUP_ORDER_VOICES, orderVoice, SFX } from '../audio/sounds';
import type { Army, BattleSnapshot } from '../campaign/state';
import { ASSETS, mapUrl, type Art } from '../data/assets';
import { minimapRect } from '../data/minimaps';
import {
  BATTLE_KINDS,
  type Building,
  type GameData,
  type Kind,
  type UnitSpriteType,
} from '../data/gamedata';
import {
  applyBuildings,
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_GRID,
  CELL_PX,
  CELL_WALL,
  decodeMap,
  findGates,
  isBlocked,
  TILE_GRID,
  TILE_PX,
  tileAt,
  tileSource,
  type CountyMap,
} from '../formats/map';
import { cursorCss } from '../ui/cursor';
import {
  defendPoint,
  entryCell as entryCellOf,
  freeCellNear,
  inward,
  nearestEdge,
} from './deploy';
import { earnsVeteran, type BattleEntity } from './entity';
import { draculaUnitRules } from './unit-rules';

const CHUNK = 16;

export interface BattleSetup {
  county: number;
  from: number;
  /** Side 0 is the player. */
  player: Army;
  enemy: Army;
  playerAttacks: boolean;
  /** Game speed slider, 0..100; 50 = normal. */
  speed: number;
  scrollSpeed: number;
  /** False in the opening battle for Fagaras: there is nowhere to retreat to. */
  canLeave: boolean;
  /** Battle in a county we hold: the land is known, only enemy units are hidden (fog starts at 1, else 2). */
  ownCounty: boolean;
  /** The county's buildings (the EXE's plus ours) and which are damaged (1) or ruined (2); default: the EXE's, intact. */
  buildings?: Building[];
  damage?: Record<number, 1 | 2>;
  /** Veterans per kind and troop health (0..1) for [player, enemy]. */
  veterans?: [Army, Army];
  health?: [number, number];
  /** Our spies sent a detailed map: the land is known (fog starts at 1). */
  knownMap?: boolean;
  /** Resume a saved battle instead of deploying the armies. */
  resume?: BattleSnapshot;
}

export interface BattleResult {
  winner: 0 | 1;
  survivors: [Army, Army];
  /** Veterans among the survivors and the survivors' mean health, per side; buildings whose gate was broken. */
  veterans: [Army, Army];
  health: [number, number];
  damage: Record<number, 1 | 2>;
}

/** Panel buttons (FUN_0045db60 hotkeys W A S G P F L M C N B; meanings from the help text at 0x46da7c..). */
export type Command =
  | 'walk'
  | 'attack'
  | 'stop'
  | 'guard'
  | 'patrol'
  | 'flee'
  | 'leave'
  | 'manoeuvre'
  | 'coward'
  | 'normal'
  | 'berserk';

export interface BattleHandle {
  destroy(): void;
  retreat(): void;
  command(c: Command): void;
  setPaused(p: boolean): void;
  setSettings(speed: number, scroll: number): void;
  status(): {
    player: number;
    enemy: number;
    selected: number;
    mode: Command | null;
  };
  drawMinimap(ctx: CanvasRenderingContext2D, w: number, h: number): void;
  centerOn(fx: number, fy: number): void;
  snapshot(): BattleSnapshot;
}

/** Sight in tiles for the shadow of war: FUN_00450fa0 gets 4 from its callers, +1 for most units, +2 crossbowmen/knights, +4 catapult/cannon. */
export const sightTiles = (type: number) =>
  4 + (type === 1 || type === 3 ? 2 : type === 6 || type === 7 ? 4 : 1);

export async function startBattle(
  host: HTMLElement,
  art: Art,
  gd: GameData,
  setup: BattleSetup,
  onEnd: (r: BattleResult) => void
): Promise<BattleHandle> {
  const app = new Application();
  await app.init({ resizeTo: host, background: '#000', antialias: false });
  host.appendChild(app.canvas);
  const cd = gd.counties[setup.county];
  const [mapBuf, buildingBuf, spriteList] = await Promise.all([
    fetch(mapUrl(cd.map)).then((r) => r.arrayBuffer()),
    fetch(mapUrl('building')).then((r) => r.arrayBuffer()),
    fetch(`${ASSETS}/unit-sprites.json`).then(
      (r) => r.json() as Promise<UnitSpriteType[]>
    ),
  ]);
  // Castles, fortifications and towers of this county (FUN_00414790), each
  // stamped from BUILDING.MAP in its state: variant 0 intact, 1 damaged
  // (gate open), 2 ruined (FUN_00412110).
  const buildings =
    setup.buildings ?? gd.buildings.filter((b) => b.county === setup.county);
  const damage = { ...setup.damage };
  let map: CountyMap = decodeMap(mapBuf);
  buildings.forEach((b, i) => {
    map = applyBuildings(map, buildingBuf, [b], damage[i] ?? 0);
  });
  const sprites = new Map(
    spriteList
      .filter((t) => t.type <= 7 && t.states[0].frames)
      .map((t) => [t.type, t])
  );
  const framesOf = (type: number, anim: Anim) =>
    sprites.get(type)?.states[anim].frames ?? 0;
  const passable = (x: number, y: number) => !isBlocked(map, x, y);
  const cellFlags = (x: number, y: number) =>
    x < 0 || y < 0 || x >= CELL_GRID || y >= CELL_GRID
      ? 0
      : map.cells[x * CELL_GRID + y];
  // Towers and walls: shooters inside a building (0x100000) reach and see
  // further, and a wall cell (0x80000) on the line of fire covers the target.
  const rules = draculaUnitRules({
    elevated: (x, y) => (cellFlags(x, y) & CELL_ELEVATED) !== 0,
    wall: (x, y) => (cellFlags(x, y) & CELL_WALL) !== 0,
  });
  /**
   * Castle gates (help text: "Open your gates by deselecting all and click on
   * the gate. Open enemy gates by selecting a juggernaut and click on the
   * gate."). The castle belongs to the defenders. Shut gates are wall cells;
   * open ones are cleared and drawn with the BUILDING.MAP variant-1 tiles. Our
   * own gate toggles; a broken enemy gate stays open.
   */
  const gates = findGates(buildingBuf, buildings)
    .filter((g) => (damage[g.building] ?? 0) < 2)
    .map((g) => ({ ...g, open: false, broken: false, batter: 0 }));
  const gateOwner: 0 | 1 = setup.playerAttacks ? 1 : 0;
  /** Tower doorways: cell flag 0x80000 without the 0x40000 wall bit (walls are 0xc0000, the inside 0x100000). */
  const doorway = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < CELL_GRID &&
    y < CELL_GRID &&
    (map.cells[x * CELL_GRID + y] & (CELL_BLOCKED | CELL_WALL)) === CELL_WALL;

  const camera = new Container();
  app.stage.addChild(camera);
  camera.addChild(bakeTerrain(app, art, map));
  const unitLayer = new Container();
  unitLayer.sortableChildren = true;
  camera.addChild(unitLayer);
  /**
   * Shadow of war, per tile like the EXE's 130x130 byte grid at DAT_007564d3:
   * 2 = unexplored (black, nothing drawn), 1 = land known but enemies hidden,
   * 0 = seen. Starts at 1 in our own county (FUN_0044a4e0) else 2
   * (FUN_0044a120); our units clear it permanently around them (FUN_00450fa0).
   */
  const fog = new Uint8Array(TILE_GRID * TILE_GRID).fill(
    setup.ownCounty || setup.knownMap ? 1 : 2
  );
  if (setup.resume) {
    fog.set(Uint8Array.from(atob(setup.resume.fog), (c) => c.charCodeAt(0)));
  }
  const fogCanvas = document.createElement('canvas');
  fogCanvas.width = fogCanvas.height = TILE_GRID;
  const fogCtx = fogCanvas.getContext('2d')!;
  const fogImg = fogCtx.createImageData(TILE_GRID, TILE_GRID);
  const fogTex = Texture.from(fogCanvas);
  fogTex.source.scaleMode = 'linear';
  const fogSprite = new Sprite(fogTex);
  fogSprite.scale.set(TILE_PX);
  camera.addChild(fogSprite);
  let fogDirty = true;
  const fogAt = (px: number, py: number) =>
    fog[
      Math.min(127, Math.max(0, Math.floor(px / TILE_PX))) * TILE_GRID +
        Math.min(127, Math.max(0, Math.floor(py / TILE_PX)))
    ];
  const drawFog = () => {
    for (let x = 0; x < TILE_GRID; x++) {
      for (let y = 0; y < TILE_GRID; y++) {
        const o = (y * TILE_GRID + x) * 4;
        fogImg.data[o + 3] = fog[x * TILE_GRID + y] === 2 ? 255 : 0;
      }
    }
    fogCtx.putImageData(fogImg, 0, 0);
    fogTex.source.update();
    fogDirty = false;
  };
  const reveal = (e: BattleEntity) => {
    const tx = Math.floor(e.position!.x / TILE_PX);
    const ty = Math.floor(e.position!.y / TILE_PX);
    // Standing in a building adds 2 tiles of sight (FUN_004571c0).
    const r = sightTiles(e.unit!.type) + (isElevated(e, rules) ? 2 : 0);
    for (let x = tx - r; x <= tx + r; x++) {
      for (let y = ty - r; y <= ty + r; y++) {
        if (x < 0 || y < 0 || x >= TILE_GRID || y >= TILE_GRID) continue;
        if ((x - tx) ** 2 + (y - ty) ** 2 > r * r) continue;
        if (fog[x * TILE_GRID + y]) {
          fog[x * TILE_GRID + y] = 0;
          fogDirty = true;
        }
      }
    }
  };
  const visibleEnemy = (e: BattleEntity) =>
    e.unit!.side === 0 || fogAt(e.position!.x, e.position!.y) === 0;
  const fx = new Graphics();
  camera.addChild(fx);

  // --- Armies: attackers enter at the border cell recorded for (county,
  // neighbour), defenders hold the castle courtyard behind its shut gate.
  const world = createWorld<BattleEntity>();
  // With every gate open, so a castle courtyard counts as part of the land.
  const ground = openGround(
    (x, y) =>
      passable(x, y) ||
      gates.some((g) => g.cells.some((c) => c.x === x && c.y === y))
  );
  const entryCell = entryCellOf(gd, setup.county, setup.from);
  const attackAt = ground.near(inward(entryCell, 0.08));
  const defendAt = ground.near(defendPoint(buildings, entryCell));
  const gateLayer = new Container();
  camera.addChildAt(gateLayer, 1); // just above the terrain
  const setGate = (i: number, open: boolean, sound = true) => {
    const g = gates[i];
    if (g.open === open) return;
    g.open = open;
    for (const c of g.cells) {
      const k = c.x * CELL_GRID + c.y;
      map.cells[k] = open
        ? map.cells[k] & ~CELL_BLOCKED
        : map.cells[k] | CELL_BLOCKED;
    }
    gateLayer.removeChildren().forEach((c) => c.destroy());
    for (const og of gates) {
      if (!og.open) continue;
      for (const t of og.tiles) {
        const src = tileSource(t.index);
        const sp = new Sprite(
          art.texture(
            'battle',
            rect(src.x, src.y, src.x + TILE_PX, src.y + TILE_PX)
          )
        );
        sp.position.set(t.x * TILE_PX, t.y * TILE_PX);
        gateLayer.addChild(sp);
      }
    }
    if (sound) {
      const c = g.cells[0];
      audio.playAt(
        SFX.gate,
        camera.x + c.x * CELL_PX * camera.scale.x,
        camera.y + c.y * CELL_PX * camera.scale.y,
        app.screen.width,
        app.screen.height
      );
    }
    for (const u of world.with('position', 'unit')) if (u.path) u.repathIn = 0;
  };
  const gateAt = (p: Point) =>
    gates.findIndex((g) =>
      g.cells.some(
        (c) =>
          Math.abs(c.x * CELL_PX + 10 - p.x) <= 24 &&
          Math.abs(c.y * CELL_PX + 10 - p.y) <= 24
      )
    );
  const gateCentre = (i: number) => {
    const cs = gates[i].cells;
    return {
      x: cs.reduce((a, c) => a + c.x, 0) / cs.length,
      y: cs.reduce((a, c) => a + c.y, 0) / cs.length,
    };
  };
  const cellOfPx = (p: Point) => ({
    x: Math.floor(p.x / CELL_PX),
    y: Math.floor(p.y / CELL_PX),
  });
  /** Path for a unit to the near side of a shut gate: the closest open cell around it that it can actually reach. */
  const pathToGate = (u: BattleEntity, i: number) => {
    const c = gateCentre(i);
    const from = cellOfPx(u.position!);
    const cands: Point[] = [];
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        const x = Math.round(c.x) + dx;
        const y = Math.round(c.y) + dy;
        if (passable(x, y)) cands.push({ x, y });
      }
    }
    cands.sort(
      (a, b) =>
        Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y)
    );
    for (const g of cands) {
      const path = findPath(passable, CELL_GRID, from, g, 20000, doorway);
      if (path) return path;
    }
    return undefined;
  };
  const taken = new Set<string>();
  /** Unit stats from the EXE tables, [base, upgraded]; veterans fight with the upgraded column. */
  const statsFor = (k: Kind, veteran: boolean) => {
    const u = gd.units;
    const lvl = veteran ? 1 : 0;
    return {
      hp: u.hp[k][lvl],
      attack: u.attack[k][lvl],
      accuracy: u.accuracy[k][lvl],
      defence: u.defence[k][lvl],
      range: u.range[k][lvl],
      // Mounted knights move twice as fast (design).
      speed: u.speed[k][lvl] * (k === 3 ? 2 : 1),
      reload: u.range[k][lvl] ? (k >= 6 ? 4 : 2.2) : 1.1,
    };
  };
  const vetLeft: [Army, Army] = [
    { ...setup.veterans?.[0] },
    { ...setup.veterans?.[1] },
  ];
  const addUnit = (
    k: Kind,
    side: 0 | 1,
    x: number,
    y: number,
    hold: boolean,
    veteran?: boolean
  ) => {
    if (veteran === undefined) {
      veteran = (vetLeft[side][k] ?? 0) > 0;
      if (veteran) vetLeft[side][k]! -= 1;
    }
    const stats = statsFor(k, veteran);
    const fit = setup.health?.[side] ?? 1;
    return world.add({
      position: { x, y },
      hold,
      veteran,
      kind: k,
      // The training index is also the sprite table index (FUN_00454f20).
      unit: {
        type: k,
        side,
        dir: side ? 4 : 0,
        frame: 0,
        anim: Anim.Walk,
        animTime: Math.random(),
        moving: false,
      },
      stats,
      health: { hp: Math.max(1, Math.round(stats.hp * fit)), max: stats.hp },
    });
  };
  const spawn = (army: Army, side: 0 | 1, at: Point, hold = false) => {
    let i = 0;
    for (const k of BATTLE_KINDS) {
      for (let n = 0; n < (army[k] ?? 0); n++, i++) {
        const size = rules.footprint(k);
        const w = hold ? 3 : 8;
        const c = freeCellNear(
          map,
          hold ? null : ground.onMain,
          at.x + ((i % w) - Math.floor(w / 2)) * 2,
          at.y + Math.floor(i / w) * 2,
          taken,
          size
        );
        if (!c) continue;
        for (let dx = 0; dx < size; dx++) {
          for (let dy = 0; dy < size; dy++)
            taken.add(`${c.x + dx},${c.y + dy}`);
        }
        addUnit(k, side, c.x * CELL_PX + 10, c.y * CELL_PX + 10, hold);
      }
    }
  };
  /**
   * Garrisons man towers (FUN_0041a110 -> FUN_004175d0 -> FUN_00417180):
   * kind-1 towers get crossbowmen at building cell (x*2+3, y*2+3), kind-0
   * towers sword/crossbow groups at (x*2+2, y*2+3); they hold their post.
   * Fagaras is the EXE's fixed opening (5 crossbowmen in building 3);
   * elsewhere one or two random towers get a group of 5 (design choice).
   */
  const garrison = (army: Army, side: 0 | 1) => {
    const towers = buildings
      .map((b, idx) => ({ b, idx }))
      .filter(({ b }) => b.kind === 0 || b.kind === 1);
    const picked =
      setup.county === 3
        ? towers.filter(({ idx }) => idx === 3)
        : towers
            .sort(() => Math.random() - 0.5)
            .slice(0, 1 + Math.floor(Math.random() * 2));
    const rest: Army = { ...army };
    for (const { b } of picked) {
      const xbow = Math.min(5, rest[1] ?? 0);
      const sword = b.kind === 0 ? Math.min(5 - xbow, rest[0] ?? 0) : 0;
      if (!xbow && !sword) continue;
      rest[1] = (rest[1] ?? 0) - xbow;
      rest[0] = (rest[0] ?? 0) - sword;
      spawn(
        { 1: xbow, 0: sword },
        side,
        { x: b.x * 2 + (b.kind === 1 ? 3 : 2), y: b.y * 2 + 3 },
        true
      );
    }
    // About 40% wait at the county's camp spots (FUN_0041a110 /
    // FUN_00414db0), the rest hold the castle.
    const camps = cd.camps.map(([x, y]) => ground.near({ x, y }));
    if (camps.length && setup.county !== 3) {
      const share = (a: Army, n: number): Army =>
        Object.fromEntries(
          BATTLE_KINDS.map((k) => [k, Math.floor(((a[k] ?? 0) * 0.4) / n)])
        );
      const part = share(rest, camps.length);
      for (const at of camps) {
        spawn(part, side, at);
        for (const k of BATTLE_KINDS) rest[k] = (rest[k] ?? 0) - (part[k] ?? 0);
      }
    }
    spawn(rest, side, defendAt);
  };
  // A damaged castle's gate stands open.
  gates.forEach((g, i) => {
    if (damage[g.building]) {
      g.broken = true;
      setGate(i, true, false);
    }
  });
  setup.resume?.gates?.forEach((o, i) => {
    if (o && gates[i]) setGate(i, true, false);
  });
  if (setup.resume) {
    // Saved units stand back on the cell they were walking through.
    for (const r of setup.resume.units) {
      const e = addUnit(
        r.kind,
        r.side,
        Math.floor(r.x / CELL_PX) * CELL_PX + 10,
        Math.floor(r.y / CELL_PX) * CELL_PX + 10,
        !!r.hold,
        !!r.veteran
      );
      e.health!.hp = r.hp;
      e.unit!.dir = r.dir;
      e.mind = r.mind;
    }
  } else if (setup.playerAttacks) {
    spawn(setup.player, 0, attackAt);
    garrison(setup.enemy, 1);
  } else {
    garrison(setup.player, 0);
    spawn(setup.enemy, 1, attackAt);
  }

  // --- Camera: start on the player's army.
  const playerStart = setup.playerAttacks ? attackAt : defendAt;
  camera.position.set(
    -playerStart.x * CELL_PX + app.screen.width / 2,
    -playerStart.y * CELL_PX + app.screen.height / 2
  );
  if (setup.resume) {
    const c = setup.resume.camera;
    camera.scale.set(c.scale);
    camera.position.set(c.x, c.y);
  }
  const toWorld = (sx: number, sy: number) => ({
    x: (sx - camera.x) / camera.scale.x,
    y: (sy - camera.y) / camera.scale.y,
  });
  const clampCamera = () => {
    const s = camera.scale.x;
    const W = CELL_GRID * CELL_PX * s;
    camera.x = Math.min(0, Math.max(app.screen.width - W, camera.x));
    camera.y = Math.min(0, Math.max(app.screen.height - W, camera.y));
  };
  const canvas = app.canvas;
  const box = new Graphics();
  app.stage.addChild(box);
  const local = (e: PointerEvent | WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  let drag: { x: number; y: number; moved: boolean; pan: boolean } | null =
    null;
  // Pinch zoom: trackpads send ctrl+wheel (handled in onWheel); touch screens use two pointers.
  const touches = new Map<number, Point>();
  let pinch: { d: number; s: number } | null = null;
  // Edge scrolling like the original (FUN_0044ba30 scrolls when the mouse
  // touches the screen edge), faster nearer the edge.
  let mouse: Point | null = null;
  const EDGE = 48;
  let paused = false;
  /** Walk (default), Attack (fight on the way) or Patrol, chosen with the panel buttons for the next click. */
  let mode: 'walk' | 'attack' | 'patrol' | null = null;
  const selected = () =>
    [...world.with('position', 'unit')].filter((e) => e.selected && alive(e));

  const zoomAt = (p: Point, s: number) => {
    const before = toWorld(p.x, p.y);
    s = Math.min(3, Math.max(0.35, s));
    camera.scale.set(s);
    camera.x = p.x - before.x * s;
    camera.y = p.y - before.y * s;
    clampCamera();
  };
  const onDown = (e: PointerEvent) => {
    const p = local(e);
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, p);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: camera.scale.x };
        drag = null;
        box.clear();
        return;
      }
    }
    if (e.button === 2) {
      order(toWorld(p.x, p.y));
      return;
    }
    drag = { x: p.x, y: p.y, moved: false, pan: e.button === 1 || e.shiftKey };
  };
  canvas.style.cursor = cursorCss(art, 'battle');
  /** FUN_00451fd0: sword by default; with troops selected, crossed swords over an enemy, else the move-target box. */
  const updateCursor = (p: Point) => {
    const wp = toWorld(p.x, p.y);
    const anySelected = [...world.with('unit')].some(
      (u) => u.selected && alive(u)
    );
    const overEnemy = [...world.with('position', 'unit')].some(
      (u) =>
        u.unit.side === 1 &&
        alive(u) &&
        visibleEnemy(u) &&
        Math.hypot(u.position.x - wp.x, u.position.y - wp.y) < 18
    );
    const c = cellOfPx(wp);
    const blocked = !passable(c.x, c.y) && !doorway(c.x, c.y);
    canvas.style.cursor = cursorCss(
      art,
      !anySelected
        ? 'battle'
        : overEnemy
          ? 'attack'
          : blocked
            ? 'blocked'
            : 'move'
    );
  };
  const onMove = (e: PointerEvent) => {
    mouse = e.pointerType === 'mouse' ? local(e) : null;
    updateCursor(local(e));
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, local(e));
      if (pinch && touches.size === 2) {
        const [a, b] = [...touches.values()];
        zoomAt(
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          (pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d
        );
        return;
      }
    }
    if (!drag) return;
    const p = local(e);
    drag.moved ||= Math.hypot(p.x - drag.x, p.y - drag.y) > 4;
    if (!drag.moved) return;
    if (drag.pan) {
      camera.x += e.movementX;
      camera.y += e.movementY;
      clampCamera();
    } else {
      box
        .clear()
        .rect(
          Math.min(drag.x, p.x),
          Math.min(drag.y, p.y),
          Math.abs(p.x - drag.x),
          Math.abs(p.y - drag.y)
        )
        .stroke({ color: 0x00ff00, width: 1 });
    }
  };
  const onUp = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag) return;
    const p = local(e);
    box.clear();
    if (!drag.pan && !drag.moved && clickGate(toWorld(p.x, p.y))) {
      drag = null;
      return;
    }
    if (!drag.pan) {
      const a = toWorld(drag.x, drag.y);
      const b = toWorld(p.x, p.y);
      const r = drag.moved
        ? {
            x0: Math.min(a.x, b.x),
            y0: Math.min(a.y, b.y),
            x1: Math.max(a.x, b.x),
            y1: Math.max(a.y, b.y),
          }
        : { x0: b.x - 16, y0: b.y - 16, x1: b.x + 16, y1: b.y + 16 };
      for (const u of world.with('position', 'unit')) {
        u.selected =
          u.unit.side === 0 &&
          alive(u) &&
          u.position.x >= r.x0 &&
          u.position.x <= r.x1 &&
          u.position.y >= r.y0 &&
          u.position.y <= r.y1;
      }
    }
    drag = null;
  };
  /** Mouse wheel steps; trackpad pinch arrives as ctrl+wheel with small deltas (Chrome, Edge, Firefox). */
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = local(e);
    const dy =
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    zoomAt(
      p,
      camera.scale.x *
        (e.ctrlKey || e.metaKey
          ? Math.exp(-dy * 0.015)
          : dy < 0
            ? 1.15
            : 1 / 1.15)
    );
  };
  /** Safari/WebKit report trackpad pinch as gesture events instead. */
  let gestureStart = 1;
  const onGestureStart = (e: Event) => {
    e.preventDefault();
    gestureStart = camera.scale.x;
  };
  const onGestureChange = (e: Event) => {
    e.preventDefault();
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    const r = canvas.getBoundingClientRect();
    zoomAt(
      {
        x: (g.clientX ?? r.width / 2) - r.left,
        y: (g.clientY ?? r.height / 2) - r.top,
      },
      gestureStart * g.scale
    );
  };
  const onLeave = () => {
    mouse = null;
  };
  const keys = new Set<string>();
  const ku = (e: KeyboardEvent) => keys.delete(e.key);
  const HOTKEYS: Record<string, Command> = {
    w: 'walk',
    a: 'attack',
    s: 'stop',
    g: 'guard',
    p: 'patrol',
    f: 'flee',
    l: 'leave',
    m: 'manoeuvre',
    c: 'coward',
    n: 'normal',
    b: 'berserk',
  };
  const kd = (e: KeyboardEvent) => {
    keys.add(e.key);
    if (paused || e.ctrlKey || e.metaKey) return;
    const centre = { x: app.screen.width / 2, y: app.screen.height / 2 };
    if (e.key === '+' || e.key === '=') zoomAt(centre, camera.scale.x * 1.15);
    else if (e.key === '-') zoomAt(centre, camera.scale.x / 1.15);
    else if (HOTKEYS[e.key.toLowerCase()])
      command(HOTKEYS[e.key.toLowerCase()]);
  };
  const noMenu = (e: Event) => e.preventDefault();
  canvas.addEventListener('contextmenu', noMenu);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.style.touchAction = 'none';
  host.addEventListener('wheel', onWheel, { passive: false });
  host.addEventListener('gesturestart', onGestureStart);
  host.addEventListener('gesturechange', onGestureChange);
  addEventListener('keydown', kd);
  addEventListener('keyup', ku);

  /** Where units leave the field: the edge they came in by (attackers) or the nearest map edge (defenders). */
  const exitFor = (e: BattleEntity) =>
    setup.playerAttacks ? entryCell : nearestEdge(cellOfPx(e.position!));
  const sendAway = (u: BattleEntity) => {
    u.leaving = true;
    u.target = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.path =
      findPath(
        passable,
        CELL_GRID,
        cellOfPx(u.position!),
        exitFor(u),
        undefined,
        doorway
      ) ?? undefined;
  };
  const left: Army = {}; // units that left the field alive (survivors)
  function command(c: Command) {
    const sel = selected();
    switch (c) {
      case 'walk':
      case 'attack':
      case 'patrol':
        mode = c;
        break;
      case 'stop':
        for (const u of sel) {
          u.flee = undefined;
          u.path = undefined;
          u.target = undefined;
          u.forcedMove = false;
          u.attackMove = false;
          u.patrol = undefined;
          u.hold = false;
        }
        break;
      case 'guard':
        for (const u of sel) {
          u.path = undefined;
          u.target = undefined;
          u.forcedMove = false;
          u.patrol = undefined;
          u.hold = true;
        }
        break;
      case 'flee':
      case 'leave':
        if (setup.canLeave) for (const u of sel) sendAway(u);
        break;
      case 'coward':
      case 'normal':
      case 'berserk':
        for (const u of sel) u.mind = c;
        break;
      case 'manoeuvre':
        break; // multi-point manoeuvres are not reconstructed
    }
  }

  /** Left click on a gate: our own opens/shuts with nothing selected; selected juggernauts go and break an enemy one. */
  function clickGate(p: Point) {
    const i = gateAt(p);
    if (i < 0) return false;
    const sel = selected();
    if (gateOwner === 0) {
      if (sel.length) return false;
      setGate(i, !gates[i].open);
      return true;
    }
    const rams = sel.filter((u) => u.kind === 5);
    if (!rams.length || gates[i].open) return false;
    for (const u of rams) {
      u.ram = i;
      u.target = undefined;
      u.hold = false;
      u.patrol = undefined;
      u.flee = undefined;
      u.forcedMove = true;
      u.path = pathToGate(u, i);
    }
    audio.play(orderVoice(5));
    fx.circle(p.x, p.y, 10).stroke({ color: 0xff3030, width: 2 });
    return true;
  }

  /** Right click: attack the enemy under the cursor ("click on an enemy to attack"), else walk in formation. */
  function order(p: Point) {
    const sel = selected();
    if (!sel.length) return;
    const m = mode;
    mode = null;
    // Acknowledgement (FUN_0044b430 / FUN_0044b830): one unit, its type's
    // voice at its position; several, a random voice.
    if (sel.length === 1) {
      audio.playAt(
        orderVoice(sel[0].unit.type),
        camera.x + sel[0].position.x * camera.scale.x,
        camera.y + sel[0].position.y * camera.scale.y,
        app.screen.width,
        app.screen.height
      );
    } else {
      audio.play(
        GROUP_ORDER_VOICES[
          Math.floor(Math.random() * GROUP_ORDER_VOICES.length)
        ]
      );
    }
    const enemy = [...world.with('position', 'unit')].find(
      (e) =>
        e.unit.side === 1 &&
        alive(e) &&
        visibleEnemy(e) &&
        Math.hypot(e.position.x - p.x, e.position.y - p.y) < 18
    );
    const goal = cellOfPx(p);
    const w = Math.ceil(Math.sqrt(sel.length));
    const used = new Set<string>();
    sel.forEach((u, i) => {
      u.hold = false;
      u.leaving = false;
      u.patrol = undefined;
      u.flee = undefined;
      if (enemy) {
        u.target = enemy;
        u.ordered = true;
        u.forcedMove = false;
        u.path = undefined;
        return;
      }
      const g =
        freeCellNear(
          map,
          null,
          goal.x + ((i % w) - Math.floor(w / 2)) * 2,
          goal.y + (Math.floor(i / w) - Math.floor(w / 2)) * 2,
          used
        ) ?? goal;
      used.add(`${g.x},${g.y}`);
      u.target = undefined;
      u.forcedMove = true;
      u.attackMove = m === 'attack';
      const from = cellOfPx(u.position);
      u.path =
        findPath(passable, CELL_GRID, from, g, undefined, doorway) ?? undefined;
      if (!u.path) u.forcedMove = false;
      else if (m === 'patrol') u.patrol = [from, g];
    });
    fx.circle(p.x, p.y, 8).stroke({
      color: enemy ? 0xff3030 : 0x30ff30,
      width: 2,
    });
  }

  if (import.meta.env.DEV) {
    // Dev-only hook for checks in the browser console.
    (window as unknown as { __battle: unknown }).__battle = {
      world,
      map,
      passable,
      fog,
      doorway,
      findPath,
      gates,
      clickGate,
      gateCentre,
    };
  }

  // --- Simulation and render loop.
  const sideBase = (
    def: UnitSpriteType,
    anim: Anim,
    side: 0 | 1
  ): { base: [number, number]; tint: boolean } => {
    const st = def.states[anim].frames ? def.states[anim] : def.states[0];
    const b = st.base[side] ?? st.base[0];
    // Some side-1 rows lie past the end of BATTLE.ART: use side 0, tinted.
    return b[1] + def.size * 8 <= art.height('battle')
      ? { base: b, tint: false }
      : { base: st.base[0], tint: side === 1 };
  };
  const viewOf = (e: BattleEntity) => {
    if (!e.view) {
      const c = new Container();
      c.addChild(new Sprite(), new Graphics());
      unitLayer.addChild(c);
      e.view = c;
    }
    return e.view as Container;
  };
  const removeView = (e: BattleEntity) => {
    (e.view as Container | undefined)?.destroy({ children: true });
    e.view = undefined;
  };
  let siegeTick = 2;
  let ended = false;
  let elapsed = setup.resume?.elapsed ?? 0;
  const finish = (winner: 0 | 1) => {
    if (ended) return;
    ended = true;
    const survivors: [Army, Army] = [{}, {}];
    const veterans: [Army, Army] = [{}, {}];
    const hp: [number[], number[]] = [[], []];
    for (const e of world.with('unit', 'health')) {
      if (!alive(e)) continue;
      const k = e.kind!;
      const s = survivors[e.unit.side];
      s[k] = (s[k] ?? 0) + 1;
      hp[e.unit.side].push(e.health.hp / e.health.max);
      if (e.veteran) {
        veterans[e.unit.side][k] = (veterans[e.unit.side][k] ?? 0) + 1;
      }
    }
    for (const [k, n] of Object.entries(left)) {
      survivors[0][+k as Kind] = (survivors[0][+k as Kind] ?? 0) + (n ?? 0);
    }
    const mean = (a: number[]) =>
      a.length ? a.reduce((x, y) => x + y, 0) / a.length : 1;
    const broken: Record<number, 1 | 2> = {};
    for (const g of gates) {
      if (g.broken) {
        broken[g.building] = Math.max(damage[g.building] ?? 0, 1) as 1 | 2;
      }
    }
    setTimeout(
      () =>
        onEnd({
          winner,
          survivors,
          veterans,
          health: [mean(hp[0]), mean(hp[1])],
          damage: broken,
        }),
      900
    );
  };
  /** Sounds of what the combat step did (FUN_00459ee0 melee, FUN_0045a520 ranged), and veteran promotions. */
  const events: UnitEvent[] = [];
  const handleEvents = () => {
    for (const ev of events) {
      if (ev.kind === 'death') {
        // No death sound was found in the EXE. A killer that earned it
        // becomes a veteran and fights with the upgraded stats from now on.
        const killer = ev.killer as BattleEntity | undefined;
        if (killer && earnsVeteran(killer)) {
          killer.veteran = true;
          const st = statsFor(killer.kind!, true);
          killer.health!.hp += st.hp - killer.stats!.hp;
          killer.health!.max = st.hp;
          killer.stats = st;
        }
        continue;
      }
      const id =
        ev.kind === 'melee'
          ? SFX.melee[Math.floor(Math.random() * SFX.melee.length)]
          : ev.type === 6
            ? SFX.catapultFire
            : ev.type === 7
              ? Math.random() < 0.001
                ? SFX.cannonExplode
                : SFX.cannonFire
              : ev.type === 5
                ? SFX.juggernaut
                : SFX.bowFire[Math.floor(Math.random() * 2)];
      if (fogAt(ev.x, ev.y) !== 0) continue; // unseen fights stay quiet
      audio.playAt(
        id,
        camera.x + ev.x * camera.scale.x,
        camera.y + ev.y * camera.scale.y,
        app.screen.width,
        app.screen.height
      );
    }
    events.length = 0;
  };
  const loop = createSystemLoop(world, [
    (w) => targetingSystem(w, rules),
    (w, dt) => movementSystem(w, dt, rules, passable, doorway),
    (w, dt) => combatSystem(w, dt, rules, Math.random, events),
    handleEvents,
    (w, dt) => animationSystem(w, dt, rules, framesOf, removeView),
  ]);

  app.ticker.add((t) => {
    if (paused) return;
    const pan = (300 + setup.scrollSpeed * 8) * (t.deltaMS / 1000);
    if (keys.has('ArrowLeft')) camera.x += pan;
    if (keys.has('ArrowRight')) camera.x -= pan;
    if (keys.has('ArrowUp')) camera.y += pan;
    if (keys.has('ArrowDown')) camera.y -= pan;
    if (mouse && !drag) {
      const ramp = (d: number) =>
        d < EDGE ? pan * (0.35 + 0.65 * (1 - d / EDGE)) : 0;
      camera.x += ramp(mouse.x) - ramp(app.screen.width - mouse.x);
      camera.y += ramp(mouse.y) - ramp(app.screen.height - mouse.y);
    }
    clampCamera();
    // The game speed slider scales time: 0.4x at 0, 1x at 50, 1.6x at 100.
    const dt = loop.step(t.deltaMS, 0.4 + (setup.speed / 50) * 0.6);
    elapsed += dt;
    // Units that reached the edge leave the field alive.
    for (const e of world.with('position', 'unit')) {
      if (!e.leaving || !alive(e)) continue;
      const ex = exitFor(e);
      const c = cellOfPx(e.position);
      if (Math.abs(c.x - ex.x) + Math.abs(c.y - ex.y) <= 3) {
        const k = e.kind!;
        left[k] = (left[k] ?? 0) + 1;
        removeView(e);
        world.remove(e);
      } else if (!e.path?.length) {
        sendAway(e);
      }
    }
    gates.forEach((g, i) => {
      if (g.open) return;
      const c = gateCentre(i);
      for (const u of world.with('position', 'unit')) {
        if (!alive(u) || u.unit.side === gateOwner) continue;
        const d = Math.hypot(
          u.position.x / CELL_PX - c.x,
          u.position.y / CELL_PX - c.y
        );
        if (u.ram === i && d < 4.5) {
          // A 2x2 juggernaut stands with its centre a few cells off the wall.
          g.broken = true;
          setGate(i, true);
          audio.play(SFX.juggernaut);
        } else if (gateOwner === 0 && d < 3 && (g.batter += dt) > 40) {
          // Without a juggernaut the enemy batters our gate down slowly:
          // 40 unit-seconds at the gate (design choice).
          g.broken = true;
          setGate(i, true);
        }
      }
      if (g.open) {
        for (const u of world.with('unit')) {
          if (u.ram === i) {
            u.ram = undefined;
            u.forcedMove = false;
            u.path = undefined;
          }
        }
      }
    });
    // Enemy attackers with nothing to fight march on our nearest shut gate
    // (design: the EXE's siege AI is not recovered).
    if (gateOwner === 0 && (siegeTick -= dt) <= 0) {
      siegeTick = 2;
      const shut = gates.map((_, i) => i).filter((i) => !gates[i].open);
      if (shut.length) {
        for (const u of world.with('position', 'unit')) {
          if (
            u.unit.side !== 1 ||
            !alive(u) ||
            u.target ||
            u.path?.length ||
            u.leaving ||
            u.flee
          ) {
            continue;
          }
          const distTo = (i: number) => {
            const c = gateCentre(i);
            return Math.hypot(
              c.x * CELL_PX - u.position.x,
              c.y * CELL_PX - u.position.y
            );
          };
          const i = shut.reduce((a, b) => (distTo(a) <= distTo(b) ? a : b));
          const c = gateCentre(i);
          if (
            Math.hypot(
              u.position.x / CELL_PX - c.x,
              u.position.y / CELL_PX - c.y
            ) < 4
          ) {
            continue;
          }
          u.path = pathToGate(u, i);
        }
      }
    }
    for (const e of world.with('position', 'unit')) {
      if (e.unit.side === 0 && alive(e)) reveal(e);
    }
    if (fogDirty) drawFog();
    fx.clear();
    for (const p of world.with('projectile')) {
      const pr = p.projectile;
      if (fogAt(pr.from.x, pr.from.y) === 2 && fogAt(pr.to.x, pr.to.y) === 2) {
        continue;
      }
      const k = pr.t / pr.duration;
      const x = pr.from.x + (pr.to.x - pr.from.x) * k;
      const y =
        pr.from.y + (pr.to.y - pr.from.y) * k - Math.sin(k * Math.PI) * 18;
      fx.circle(x, y, 2).fill(0x222222);
    }
    for (const e of world.with('position', 'unit')) {
      const def = sprites.get(e.unit.type)!;
      const { base, tint } = sideBase(def, e.unit.anim, e.unit.side);
      const v = viewOf(e);
      const s = v.children[0] as Sprite;
      const g = v.children[1] as Graphics;
      s.texture = art.texture(
        'battle',
        rect(
          base[0] + def.size * e.unit.frame,
          base[1] + def.size * e.unit.dir,
          base[0] + def.size * (e.unit.frame + 1),
          base[1] + def.size * (e.unit.dir + 1)
        )
      );
      s.tint = tint ? 0xff8080 : 0xffffff;
      v.visible = visibleEnemy(e); // enemies show only where the shadow of war is lifted
      v.position.set(e.position.x - def.size / 2, e.position.y - def.size / 2);
      v.zIndex = e.dying !== undefined ? -1 : e.position.y;
      g.clear();
      if (e.health && alive(e) && e.selected && e.unit.side === 0) {
        // Health only for our own selected units.
        const big = def.size === 64;
        const w = big ? 30 : 16;
        const x0 = def.size / 2 - w / 2;
        const top = def.size / 2 - (big ? 22 : 14);
        g.rect(x0, top, w, 3)
          .fill(0x000000)
          .rect(x0, top, w * (e.health.hp / e.health.max), 3)
          .fill(e.unit.side ? 0xd03030 : 0x30c040);
        g.ellipse(
          def.size / 2,
          def.size / 2 + 6,
          big ? 18 : 10,
          big ? 9 : 5
        ).stroke({
          color: 0x40ff40,
          width: 1,
        });
        // Help text: mind light top left (red berserk, blue normal, yellow
        // coward), white top right for veterans.
        const mind = stanceOf(e);
        g.circle(x0, top - 4, 1.6).fill(
          mind === 'berserk'
            ? 0xff3020
            : mind === 'coward'
              ? 0xffe040
              : 0x4080ff
        );
        if (e.veteran) g.circle(x0 + w, top - 4, 1.6).fill(0xffffff);
      }
    }
    if (elapsed > 0.5) {
      if (!sideCount(world, 1)) finish(0);
      else if (!sideCount(world, 0)) finish(1);
    }
  });

  return {
    snapshot: () => ({
      county: setup.county,
      elapsed,
      gates: gates.map((g) => g.open),
      fog: btoa(String.fromCharCode(...fog)),
      camera: { x: camera.x, y: camera.y, scale: camera.scale.x },
      units: [...world.with('unit', 'position', 'health')]
        .filter(alive)
        .map((e) => ({
          kind: e.kind!,
          side: e.unit.side,
          x: e.position.x,
          y: e.position.y,
          hp: e.health.hp,
          dir: e.unit.dir,
          mind: e.mind,
          hold: e.hold,
          veteran: e.veteran,
        })),
    }),
    status: () => ({
      player: sideCount(world, 0),
      enemy: sideCount(world, 1),
      selected: selected().length,
      mode,
    }),
    retreat: () => {
      if (setup.canLeave) finish(1);
    },
    command,
    setPaused: (p) => {
      paused = p;
      keys.clear();
      mouse = null;
    },
    setSettings: (speed, scroll) => {
      setup.speed = speed;
      setup.scrollSpeed = scroll;
    },
    /** Minimap: the county's own minimap with units, the shadow of war and the view. */
    drawMinimap: (ctx, w, h) => {
      const mm = art.crop('council', minimapRect(setup.county));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mm, 0, 0, w, h);
      const k = w / (CELL_GRID * CELL_PX);
      ctx.fillStyle = '#000';
      for (let x = 0; x < TILE_GRID; x++) {
        for (let y = 0; y < TILE_GRID; y++) {
          if (fog[x * TILE_GRID + y] === 2) {
            ctx.fillRect(
              (x * w) / TILE_GRID,
              (y * h) / TILE_GRID,
              w / TILE_GRID + 0.5,
              h / TILE_GRID + 0.5
            );
          }
        }
      }
      for (const e of world.with('position', 'unit')) {
        if (!alive(e) || !visibleEnemy(e)) continue;
        ctx.fillStyle = e.unit.side ? '#ff3030' : '#40a0ff';
        ctx.fillRect(e.position.x * k - 1, e.position.y * k - 1, 2, 2);
      }
      const s = camera.scale.x;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        (-camera.x / s) * k,
        (-camera.y / s) * k,
        (app.screen.width / s) * k,
        (app.screen.height / s) * k
      );
    },
    centerOn: (fx, fy) => {
      const s = camera.scale.x;
      camera.x = -fx * CELL_GRID * CELL_PX * s + app.screen.width / 2;
      camera.y = -fy * CELL_GRID * CELL_PX * s + app.screen.height / 2;
      clampCamera();
    },
    destroy: () => {
      removeEventListener('keydown', kd);
      removeEventListener('keyup', ku);
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('gesturestart', onGestureStart);
      host.removeEventListener('gesturechange', onGestureChange);
      app.destroy(true, { children: true });
    },
  };
}

/** Bakes the 128x128 tile grid into chunk textures (FUN_0044fe00 draws the same tiles 12x11 at a time). */
function bakeTerrain(app: Application, art: Art, map: CountyMap) {
  const terrain = new Container();
  for (let cx = 0; cx < TILE_GRID; cx += CHUNK) {
    for (let cy = 0; cy < TILE_GRID; cy += CHUNK) {
      const chunk = new Container();
      for (let x = 0; x < CHUNK; x++) {
        for (let y = 0; y < CHUNK; y++) {
          const src = tileSource(tileAt(map, cx + x, cy + y));
          const s = new Sprite(
            art.texture(
              'battle',
              rect(src.x, src.y, src.x + TILE_PX, src.y + TILE_PX)
            )
          );
          s.position.set(x * TILE_PX, y * TILE_PX);
          chunk.addChild(s);
        }
      }
      const rt = RenderTexture.create({
        width: CHUNK * TILE_PX,
        height: CHUNK * TILE_PX,
      });
      app.renderer.render({ container: chunk, target: rt });
      chunk.destroy({ children: true });
      const baked = new Sprite(rt);
      baked.position.set(cx * TILE_PX, cy * TILE_PX);
      terrain.addChild(baked);
    }
  }
  return terrain;
}
