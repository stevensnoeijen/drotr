import { Application, Container, Graphics, RenderTexture, Sprite, Texture } from 'pixi.js';
import { applyBuildings, CELL_BLOCKED, CELL_GRID, findGates, type Building, CELL_PX, decodeMap, isBlocked, TILE_GRID, TILE_PX, tileAt, tileSource, type CountyMap } from '../formats/map';
import { rect, type ArtLibrary } from '../data/art';
import { BATTLE_KINDS, type GameData, type Kind } from '../data/gamedata';
import type { Army, BattleSnapshot } from '../campaign/state';
import { findPath } from './pathfinding';
import { alive, animationSystem, combatSystem, isElevated, movementSystem, setTerrain, sideCount, stanceOf, targetingSystem } from './systems';
import { Anim, createWorld, type Entity, type UnitSpriteType } from './world';
import { cursorCss } from '../ui/cursor';
import { audio, GROUP_ORDER_VOICES, orderVoice, SFX } from '../audio/audio';
import type { BattleEvent } from './systems';
import { defendPoint, entryCell as entryCell_, inward, openGround } from './deploy';

const CHUNK = 16;
/** Sprite type per unit kind: the training index is also the sprite table index (FUN_00454f20). */
const SPRITE_OF: Record<number, number> = { 0: 0, 1: 1, 3: 3, 5: 5, 6: 6, 7: 7 };

export interface BattleSetup {
  county: number; from: number;
  /** Side 0 is the player. */
  player: Army; enemy: Army; playerAttacks: boolean;
  speed: number; // 0..100 slider, 50 = normal
  scrollSpeed: number;
  /** False in the opening battle for Fagaras: there is nowhere to retreat to. */
  canLeave: boolean;
  /** Battle in a county we hold: the land is known, only enemy units are hidden (fog starts at 1, else 2). */
  ownCounty: boolean;
  /** The county's buildings (the EXE's plus ours) and which are damaged (1) or ruined (2); default: the EXE's, intact. */
  buildings?: Building[]; damage?: Record<number, 1 | 2>;
  /** Veterans per kind and troop health (0..1) for [player, enemy]. */
  veterans?: [Army, Army]; health?: [number, number];
  /** Our spies sent a detailed map: the land is known (fog starts at 1). */
  knownMap?: boolean;
  /** Resume a saved battle instead of deploying the armies. */
  resume?: BattleSnapshot;
}
export interface BattleResult {
  winner: 0 | 1; survivors: [Army, Army];
  /** Veterans among the survivors and the survivors' mean health, per side; buildings whose gate was broken. */
  veterans: [Army, Army]; health: [number, number]; damage: Record<number, 1 | 2>;
}
/** Panel buttons (FUN_0045db60 hotkeys W A S G P F L M C N B; meanings from the help text at 0x46da7c..). */
export type Command = 'walk' | 'attack' | 'stop' | 'guard' | 'patrol' | 'flee' | 'leave' | 'manoeuvre' | 'coward' | 'normal' | 'berserk';
export interface BattleHandle {
  destroy(): void; retreat(): void; command(c: Command): void; setPaused(p: boolean): void; setSettings(speed: number, scroll: number): void;
  status(): { player: number; enemy: number; selected: number; mode: Command | null };
  drawMinimap(ctx: CanvasRenderingContext2D, w: number, h: number): void; centerOn(fx: number, fy: number): void;
  snapshot(): BattleSnapshot;
}

export async function startBattle(host: HTMLElement, art: ArtLibrary, gd: GameData, setup: BattleSetup, onEnd: (r: BattleResult) => void): Promise<BattleHandle> {
  const app = new Application();
  await app.init({ resizeTo: host, background: '#000', antialias: false });
  host.appendChild(app.canvas);
  const cd = gd.counties[setup.county];
  const [mapBuf, buildingBuf, spriteList] = await Promise.all([fetch(`/assets/maps/${cd.map}.map`).then((r) => r.arrayBuffer()),
    fetch('/assets/maps/building.map').then((r) => r.arrayBuffer()), fetch('/assets/unit-sprites.json').then((r) => r.json() as Promise<UnitSpriteType[]>)]);
  // castles, fortifications and towers of this county (FUN_00414790), stamped from BUILDING.MAP
  // each building in its state: BUILDING.MAP variant 0 intact, 1 damaged (gate open), 2 ruined (FUN_00412110)
  const buildings = setup.buildings ?? gd.buildings.filter((b) => b.county === setup.county);
  const damage = { ...setup.damage };
  let map = decodeMap(mapBuf); buildings.forEach((b, i) => { map = applyBuildings(map, buildingBuf, [b], damage[i] ?? 0); });
  const sprites = new Map(spriteList.filter((t) => t.type <= 7 && t.states[0].frames).map((t) => [t.type, t]));
  const passable = (x: number, y: number) => !isBlocked(map, x, y);
  const cellFlags = (x: number, y: number) => (x < 0 || y < 0 || x >= CELL_GRID || y >= CELL_GRID ? 0 : map.cells[x * CELL_GRID + y]);
  setTerrain({ elevated: (x, y) => (cellFlags(x, y) & 0x100000) !== 0, wall: (x, y) => (cellFlags(x, y) & 0x80000) !== 0 });
  /**
   * Castle gates (help text: "Open your gates by deselecting all and click on the gate. Open enemy gates by selecting a
   * juggernaut and click on the gate."). The castle belongs to the defenders. Shut gates are wall cells; open ones are
   * cleared and drawn with the BUILDING.MAP variant-1 tiles. Our own gate toggles; a broken enemy gate stays open.
   */
  const gates = findGates(buildingBuf, buildings).filter((g) => (damage[g.building] ?? 0) < 2).map((g) => ({ ...g, open: false, broken: false, batter: 0 }));
  const gateOwner: 0 | 1 = setup.playerAttacks ? 1 : 0;
  /** Tower doorways: BUILDING.MAP cell flag 0x80000 without the 0x40000 wall bit (walls are 0xc0000, the inside 0x100000). */
  const doorway = (x: number, y: number) => x >= 0 && y >= 0 && x < CELL_GRID && y < CELL_GRID && (map.cells[x * CELL_GRID + y] & 0xc0000) === 0x80000;

  const camera = new Container(); app.stage.addChild(camera);
  camera.addChild(bakeTerrain(app, art, map));
  const unitLayer = new Container(); unitLayer.sortableChildren = true; camera.addChild(unitLayer);
  /**
   * Shadow of war, per tile like the EXE's 130x130 byte grid at DAT_007564d3: 2 = unexplored (black, nothing drawn),
   * 1 = land known but enemies hidden, 0 = seen. Starts at 1 in our own county (FUN_0044a4e0) else 2 (FUN_0044a120);
   * our units clear it permanently around them (FUN_00450fa0).
   */
  const fog = new Uint8Array(TILE_GRID * TILE_GRID).fill(setup.ownCounty || setup.knownMap ? 1 : 2);
  if (setup.resume) fog.set(Uint8Array.from(atob(setup.resume.fog), (c) => c.charCodeAt(0)));
  const fogCanvas = document.createElement('canvas'); fogCanvas.width = fogCanvas.height = TILE_GRID;
  const fogCtx = fogCanvas.getContext('2d')!; const fogImg = fogCtx.createImageData(TILE_GRID, TILE_GRID);
  const fogTex = Texture.from(fogCanvas); fogTex.source.scaleMode = 'linear';
  const fogSprite = new Sprite(fogTex); fogSprite.scale.set(TILE_PX); camera.addChild(fogSprite);
  let fogDirty = true;
  const fogAt = (px: number, py: number) => fog[Math.min(127, Math.max(0, Math.floor(px / TILE_PX))) * TILE_GRID + Math.min(127, Math.max(0, Math.floor(py / TILE_PX)))];
  const drawFog = () => { for (let x = 0; x < TILE_GRID; x++) for (let y = 0; y < TILE_GRID; y++) { const o = (y * TILE_GRID + x) * 4; fogImg.data[o + 3] = fog[x * TILE_GRID + y] === 2 ? 255 : 0; }
    fogCtx.putImageData(fogImg, 0, 0); fogTex.source.update(); fogDirty = false; };
  /** Sight in tiles: FUN_00450fa0 gets 4 from its callers, +1 for most units, +2 crossbowmen/knights, +4 catapult/cannon. */
  const sight = (type: number) => 4 + (type === 1 || type === 3 ? 2 : type === 6 || type === 7 ? 4 : 1);
  const reveal = (e: Entity) => { const tx = Math.floor(e.position!.x / TILE_PX), ty = Math.floor(e.position!.y / TILE_PX), r = sight(e.unit!.type) + (isElevated(e) ? 2 : 0);
    for (let x = tx - r; x <= tx + r; x++) for (let y = ty - r; y <= ty + r; y++) {
      if (x < 0 || y < 0 || x >= TILE_GRID || y >= TILE_GRID || (x - tx) ** 2 + (y - ty) ** 2 > r * r) continue;
      if (fog[x * TILE_GRID + y]) { fog[x * TILE_GRID + y] = 0; fogDirty = true; } } };
  const visibleEnemy = (e: Entity) => e.unit!.side === 0 || fogAt(e.position!.x, e.position!.y) === 0;
  const fx = new Graphics(); camera.addChild(fx);

  // --- armies: attackers enter at the border cell recorded for (county, neighbour), defenders hold the middle ground
  const world = createWorld();
  // with every gate open, so a castle courtyard counts as part of the land
  const ground = openGround((x, y) => passable(x, y) || gates.some((g) => g.cells.some((c) => c.x === x && c.y === y)));
  const entryCell = entryCell_(gd, setup.county, setup.from);
  // attackers deploy just inside their border; defenders hold the castle courtyard behind its shut gate
  const attackAt = ground.near(inward(entryCell, 0.08));
  const defendAt = ground.near(defendPoint(buildings, entryCell));
  const gateLayer = new Container(); camera.addChildAt(gateLayer, 1); // just above the terrain
  const setGate = (i: number, open: boolean, sound = true) => { const g = gates[i]; if (g.open === open) return; g.open = open;
    for (const c of g.cells) { const k = c.x * CELL_GRID + c.y; map.cells[k] = open ? map.cells[k] & ~CELL_BLOCKED : map.cells[k] | CELL_BLOCKED; }
    gateLayer.removeChildren().forEach((c) => c.destroy());
    for (const og of gates) if (og.open) for (const t of og.tiles) { const src = tileSource(t.index);
      const sp = new Sprite(art.texture('battle', rect(src.x, src.y, src.x + TILE_PX, src.y + TILE_PX))); sp.position.set(t.x * TILE_PX, t.y * TILE_PX); gateLayer.addChild(sp); }
    if (sound) { const c = g.cells[0]; audio.playAt(SFX.gate, camera.x + c.x * CELL_PX * camera.scale.x, camera.y + c.y * CELL_PX * camera.scale.y, app.screen.width, app.screen.height); }
    for (const u of world.with('position', 'unit')) if (u.path) u.repathIn = 0; };
  const gateAt = (p: { x: number; y: number }) => gates.findIndex((g) => g.cells.some((c) => Math.abs(c.x * CELL_PX + 10 - p.x) <= 24 && Math.abs(c.y * CELL_PX + 10 - p.y) <= 24));
  const gateCentre = (i: number) => { const cs = gates[i].cells; return { x: cs.reduce((a, c) => a + c.x, 0) / cs.length, y: cs.reduce((a, c) => a + c.y, 0) / cs.length }; };
  /** Path for a unit to the near side of a shut gate: the closest open cell around it that it can actually reach. */
  const pathToGate = (u: Entity, i: number) => { const c = gateCentre(i); const from = cellOfPx(u.position!); const cands: { x: number; y: number }[] = [];
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const x = Math.round(c.x) + dx, y = Math.round(c.y) + dy; if (passable(x, y)) cands.push({ x, y }); }
    cands.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
    for (const g of cands) { const path = findPath(passable, CELL_GRID, from, g, 20000, doorway); if (path) return path; }
    return undefined; };
  const taken = new Set<string>();
  /** Unit stats from the EXE tables: [base, upgraded]; veterans fight with the upgraded column. */
  const statsFor = (k: Kind, veteran: boolean) => { const u = gd.units; const lvl = veteran ? 1 : 0;
    return { hp: u.hp[k][lvl], attack: u.attack[k][lvl], accuracy: u.accuracy[k][lvl], defence: u.defence[k][lvl], range: u.range[k][lvl], speed: u.speed[k][lvl] * (k === 3 ? 2 : 1) /* mounted knights move twice as fast */, reload: u.range[k][lvl] ? (k >= 6 ? 4 : 2.2) : 1.1 }; };
  const vetLeft: [Army, Army] = [{ ...setup.veterans?.[0] }, { ...setup.veterans?.[1] }];
  const addUnit = (k: Kind, side: 0 | 1, x: number, y: number, hold: boolean, veteran?: boolean) => {
    if (veteran === undefined) { veteran = (vetLeft[side][k] ?? 0) > 0; if (veteran) vetLeft[side][k]! -= 1; }
    const stats = statsFor(k, veteran); const fit = setup.health?.[side] ?? 1;
    const e = world.add({ position: { x, y }, hold, veteran,
      unit: { type: SPRITE_OF[k], side, dir: side ? 4 : 0, frame: 0, anim: Anim.Walk, animTime: Math.random(), moving: false },
      stats, health: { hp: Math.max(1, Math.round(stats.hp * fit)), max: stats.hp }, kind: k } as Entity & { kind: Kind });
    if (veteran) upgraded.add(e);
    return e;
  };
  const upgraded = new WeakSet<Entity>();
  const spawn = (army: Army, side: 0 | 1, at: { x: number; y: number }, hold = false) => {
    let i = 0;
    for (const k of BATTLE_KINDS) for (let n = 0; n < (army[k] ?? 0); n++, i++) {
      const size = k >= 3 ? 2 : 1; // knights and siege engines cover 2x2 cells (FUN_00456510)
      const w = hold ? 3 : 8; const c = freeCellNear(map, hold ? null : ground.onMain, at.x + ((i % w) - Math.floor(w / 2)) * 2, at.y + Math.floor(i / w) * 2, taken, size); if (!c) continue;
      for (let dx = 0; dx < size; dx++) for (let dy = 0; dy < size; dy++) taken.add(`${c.x + dx},${c.y + dy}`);
      addUnit(k, side, c.x * CELL_PX + 10, c.y * CELL_PX + 10, hold);
    }
  };
  /**
   * Garrisons man towers (FUN_0041a110 -> FUN_004175d0 -> FUN_00417180): kind-1 towers get crossbowmen at building cell
   * (x*2+3, y*2+3), kind-0 towers sword/crossbow groups at (x*2+2, y*2+3); they hold their post. Fagaras is the EXE's
   * fixed opening (5 crossbowmen in building 3); elsewhere one or two random towers get a group of 5 (design choice).
   */
  const garrison = (army: Army, side: 0 | 1) => {
    const towers = buildings.map((b, idx) => ({ b, idx })).filter(({ b }) => b.kind === 0 || b.kind === 1);
    const picked = setup.county === 3 ? towers.filter(({ idx }) => idx === 3)
      : towers.sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 2));
    const rest: Army = { ...army };
    for (const { b } of picked) {
      const xbow = Math.min(5, rest[1] ?? 0), sword = b.kind === 0 ? Math.min(5 - xbow, rest[0] ?? 0) : 0;
      if (!xbow && !sword) continue;
      rest[1] = (rest[1] ?? 0) - xbow; rest[0] = (rest[0] ?? 0) - sword;
      spawn({ 1: xbow, 0: sword }, side, { x: b.x * 2 + (b.kind === 1 ? 3 : 2), y: b.y * 2 + 3 }, true);
    }
    // about 40% wait at the county's camp spots (FUN_0041a110 / FUN_00414db0), the rest hold the castle
    const camps = cd.camps.map(([x, y]) => ground.near({ x, y }));
    if (camps.length && setup.county !== 3) {
      const share = (a: Army, n: number): Army => Object.fromEntries(BATTLE_KINDS.map((k) => [k, Math.floor((a[k] ?? 0) * 0.4 / n)]));
      const part = share(rest, camps.length);
      for (const at of camps) { spawn(part, side, at); for (const k of BATTLE_KINDS) rest[k] = (rest[k] ?? 0) - (part[k] ?? 0); }
    }
    spawn(rest, side, defendAt);
  };
  gates.forEach((g, i) => { if (damage[g.building]) { g.broken = true; setGate(i, true, false); } }); // a damaged castle's gate stands open
  setup.resume?.gates?.forEach((o, i) => { if (o && gates[i]) setGate(i, true, false); });
  if (setup.resume) for (const r of setup.resume.units) { // saved units stand back on the cell they were walking through
    const e = addUnit(r.kind, r.side, Math.floor(r.x / CELL_PX) * CELL_PX + 10, Math.floor(r.y / CELL_PX) * CELL_PX + 10, !!r.hold, !!r.veteran);
    e.health!.hp = r.hp; e.unit!.dir = r.dir; e.mind = r.mind; }
  else if (setup.playerAttacks) { spawn(setup.player, 0, attackAt); garrison(setup.enemy, 1); }
  else { garrison(setup.player, 0); spawn(setup.enemy, 1, attackAt); }

  // --- camera: start on the player's army
  const playerStart = setup.playerAttacks ? attackAt : defendAt;
  camera.position.set(-playerStart.x * CELL_PX + app.screen.width / 2, -playerStart.y * CELL_PX + app.screen.height / 2);
  if (setup.resume) { const c = setup.resume.camera; camera.scale.set(c.scale); camera.position.set(c.x, c.y); }
  const toWorld = (sx: number, sy: number) => ({ x: (sx - camera.x) / camera.scale.x, y: (sy - camera.y) / camera.scale.y });
  const clampCamera = () => { const s = camera.scale.x, W = CELL_GRID * CELL_PX * s;
    camera.x = Math.min(0, Math.max(app.screen.width - W, camera.x)); camera.y = Math.min(0, Math.max(app.screen.height - W, camera.y)); };
  const canvas = app.canvas; const box = new Graphics(); app.stage.addChild(box);
  const local = (e: PointerEvent | WheelEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  let drag: { x: number; y: number; moved: boolean; pan: boolean } | null = null;
  const onDown = (e: PointerEvent) => { const p = local(e);
    if (e.pointerType === 'touch') { touches.set(e.pointerId, p); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: camera.scale.x }; drag = null; box.clear(); return; } }
    if (e.button === 2) { order(toWorld(p.x, p.y)); return; }
    drag = { x: p.x, y: p.y, moved: false, pan: e.button === 1 || e.shiftKey }; };
  canvas.style.cursor = cursorCss(art, 'battle');
  /** FUN_00451fd0: sword by default; with troops selected, crossed swords over an enemy, else the move-target box. */
  const updateCursor = (p: { x: number; y: number }) => {
    const wp = toWorld(p.x, p.y); const anySelected = [...world.with('unit')].some((u) => u.selected && alive(u));
    const overEnemy = [...world.with('position', 'unit')].some((u) => u.unit.side === 1 && alive(u) && visibleEnemy(u) && Math.hypot(u.position.x - wp.x, u.position.y - wp.y) < 18);
    const c = cellOfPx(wp); const blocked = !passable(c.x, c.y) && !doorway(c.x, c.y);
    canvas.style.cursor = cursorCss(art, !anySelected ? 'battle' : overEnemy ? 'attack' : blocked ? 'blocked' : 'move');
  };
  const onMove = (e: PointerEvent) => { mouse = e.pointerType === 'mouse' ? local(e) : null; updateCursor(local(e));
    if (touches.has(e.pointerId)) { touches.set(e.pointerId, local(e));
      if (pinch && touches.size === 2) { const [a, b] = [...touches.values()]; zoomAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); return; } }
    if (!drag) return; const p = local(e); drag.moved ||= Math.hypot(p.x - drag.x, p.y - drag.y) > 4; if (!drag.moved) return;
    if (drag.pan) { camera.x += e.movementX; camera.y += e.movementY; clampCamera(); }
    else box.clear().rect(Math.min(drag.x, p.x), Math.min(drag.y, p.y), Math.abs(p.x - drag.x), Math.abs(p.y - drag.y)).stroke({ color: 0x00ff00, width: 1 }); };
  const onUp = (e: PointerEvent) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (!drag) return; const p = local(e); box.clear();
    if (!drag.pan && !drag.moved && clickGate(toWorld(p.x, p.y))) { drag = null; return; }
    if (!drag.pan) {
      const a = toWorld(drag.x, drag.y), b = toWorld(p.x, p.y);
      const r = drag.moved ? { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) } : { x0: b.x - 16, y0: b.y - 16, x1: b.x + 16, y1: b.y + 16 };
      for (const u of world.with('position', 'unit')) u.selected = u.unit.side === 0 && alive(u) && u.position.x >= r.x0 && u.position.x <= r.x1 && u.position.y >= r.y0 && u.position.y <= r.y1;
    }
    drag = null; };
  /** Mouse wheel steps; trackpad pinch arrives as ctrl+wheel with small deltas (Chrome, Edge, Firefox). */
  const onWheel = (e: WheelEvent) => { e.preventDefault(); const p = local(e);
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    zoomAt(p, camera.scale.x * (e.ctrlKey || e.metaKey ? Math.exp(-dy * 0.015) : dy < 0 ? 1.15 : 1 / 1.15)); };
  /** Safari/WebKit report trackpad pinch as gesture events instead. */
  let gestureStart = 1;
  const onGestureStart = (e: Event) => { e.preventDefault(); gestureStart = camera.scale.x; };
  const onGestureChange = (e: Event) => { e.preventDefault(); const g = e as Event & { scale: number; clientX: number; clientY: number };
    const r = canvas.getBoundingClientRect(); zoomAt({ x: (g.clientX ?? r.width / 2) - r.left, y: (g.clientY ?? r.height / 2) - r.top }, gestureStart * g.scale); };
  // edge scrolling like the original (FUN_0044ba30 scrolls when the mouse touches the screen edge)
  let mouse: { x: number; y: number } | null = null; const EDGE = 48; // px band that scrolls; faster nearer the edge
  const onLeave = () => { mouse = null; };
  // pinch zoom: trackpads send ctrl+wheel (handled in onWheel); touch screens use two pointers
  const touches = new Map<number, { x: number; y: number }>(); let pinch: { d: number; s: number } | null = null;
  const zoomAt = (p: { x: number; y: number }, s: number) => { const before = toWorld(p.x, p.y); s = Math.min(3, Math.max(0.35, s)); camera.scale.set(s);
    camera.x = p.x - before.x * s; camera.y = p.y - before.y * s; clampCamera(); };
  const keys = new Set<string>(); const ku = (e: KeyboardEvent) => keys.delete(e.key);
  const HOTKEYS: Record<string, Command> = { w: 'walk', a: 'attack', s: 'stop', g: 'guard', p: 'patrol', f: 'flee', l: 'leave', m: 'manoeuvre', c: 'coward', n: 'normal', b: 'berserk' };
  const kd = (e: KeyboardEvent) => { keys.add(e.key); if (paused || e.ctrlKey || e.metaKey) return;
    const centre = { x: app.screen.width / 2, y: app.screen.height / 2 };
    if (e.key === '+' || e.key === '=') zoomAt(centre, camera.scale.x * 1.15); else if (e.key === '-') zoomAt(centre, camera.scale.x / 1.15);
    else if (HOTKEYS[e.key.toLowerCase()]) command(HOTKEYS[e.key.toLowerCase()]); };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()); canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('pointerleave', onLeave); canvas.style.touchAction = 'none'; host.addEventListener('wheel', onWheel, { passive: false }); host.addEventListener('gesturestart', onGestureStart); host.addEventListener('gesturechange', onGestureChange); addEventListener('keydown', kd); addEventListener('keyup', ku);

  /** Walk (default), Attack (fight on the way) or Patrol, chosen with the panel buttons for the next click. */
  let mode: 'walk' | 'attack' | 'patrol' | null = null;
  const selected = () => [...world.with('position', 'unit')].filter((e) => e.selected && alive(e));
  const cellOfPx = (p: { x: number; y: number }) => ({ x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) });
  /** Where units leave the field: the edge they came in by (attackers) or the nearest map edge (defenders). */
  const exitFor = (e: Entity) => { if (setup.playerAttacks) return entryCell; const c = cellOfPx(e.position!);
    const d = [c.x, 255 - c.x, c.y, 255 - c.y]; const m = Math.min(...d);
    return m === d[0] ? { x: 0, y: c.y } : m === d[1] ? { x: 255, y: c.y } : m === d[2] ? { x: c.x, y: 0 } : { x: c.x, y: 255 }; };
  const sendAway = (u: Entity) => { u.leaving = true; u.target = undefined; u.hold = false; u.patrol = undefined;
    u.path = findPath(passable, CELL_GRID, cellOfPx(u.position!), exitFor(u), undefined, doorway) ?? undefined; };
  const left: Army = {}; // units that left the field alive (survivors)
  function command(c: Command) {
    const sel = selected();
    switch (c) {
      case 'walk': case 'attack': case 'patrol': mode = c; break;
      case 'stop': for (const u of sel) { u.flee = undefined; u.path = undefined; u.target = undefined; u.forcedMove = false; u.attackMove = false; u.patrol = undefined; u.hold = false; } break;
      case 'guard': for (const u of sel) { u.path = undefined; u.target = undefined; u.forcedMove = false; u.patrol = undefined; u.hold = true; } break;
      case 'flee': case 'leave': if (setup.canLeave) for (const u of sel) sendAway(u); break;
      case 'coward': case 'normal': case 'berserk': for (const u of sel) u.mind = c; break;
      case 'manoeuvre': break; // multi-point manoeuvres are not reconstructed
    }
  }

  /** Left click on a gate: our own opens/shuts with nothing selected; selected juggernauts go and break an enemy one. */
  function clickGate(p: { x: number; y: number }) {
    const i = gateAt(p); if (i < 0) return false;
    const sel = selected();
    if (gateOwner === 0) { if (sel.length) return false; setGate(i, !gates[i].open); return true; }
    const rams = sel.filter((u) => (u as Entity & { kind: Kind }).kind === 5);
    if (!rams.length || gates[i].open) return false;
    for (const u of rams) { u.ram = i; u.target = undefined; u.hold = false; u.patrol = undefined; u.flee = undefined; u.forcedMove = true;
      u.path = pathToGate(u, i); }
    audio.play(orderVoice(5)); fx.circle(p.x, p.y, 10).stroke({ color: 0xff3030, width: 2 });
    return true;
  }

  /** Right click: attack the enemy under the cursor ("click on an enemy to attack"), else walk in formation. */
  function order(p: { x: number; y: number }) {
    const sel = selected();
    if (!sel.length) return;
    const m = mode; mode = null;
    // acknowledgement (FUN_0044b430/FUN_0044b830): one unit -> its type's voice at its position; several -> a random voice
    if (sel.length === 1) audio.playAt(orderVoice(sel[0].unit.type), camera.x + sel[0].position.x * camera.scale.x, camera.y + sel[0].position.y * camera.scale.y, app.screen.width, app.screen.height);
    else audio.play(GROUP_ORDER_VOICES[Math.floor(Math.random() * GROUP_ORDER_VOICES.length)]);
    const enemy = [...world.with('position', 'unit')].find((e) => e.unit.side === 1 && alive(e) && visibleEnemy(e) && Math.hypot(e.position.x - p.x, e.position.y - p.y) < 18);
    const goal = { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) }; const w = Math.ceil(Math.sqrt(sel.length)); const used = new Set<string>();
    sel.forEach((u, i) => {
      u.hold = false; u.leaving = false; u.patrol = undefined; u.flee = undefined;
      if (enemy) { u.target = enemy; u.ordered = true; u.forcedMove = false; u.path = undefined; return; }
      const g = freeCellNear(map, null, goal.x + ((i % w) - Math.floor(w / 2)) * 2, goal.y + (Math.floor(i / w) - Math.floor(w / 2)) * 2, used) ?? goal; used.add(`${g.x},${g.y}`);
      u.target = undefined; u.forcedMove = true; u.attackMove = m === 'attack';
      const from = cellOfPx(u.position);
      u.path = findPath(passable, CELL_GRID, from, g, undefined, doorway) ?? undefined;
      if (!u.path) u.forcedMove = false;
      else if (m === 'patrol') u.patrol = [from, g];
    });
    fx.circle(p.x, p.y, 8).stroke({ color: enemy ? 0xff3030 : 0x30ff30, width: 2 });
  }

  if (import.meta.env.DEV) (window as unknown as { __battle: unknown }).__battle = { world, map, passable, fog, doorway, findPath, gates, clickGate, gateCentre }; // gates included for checks // dev-only hook for browser checks

  // --- render loop
  const sideBase = (def: UnitSpriteType, anim: Anim, side: 0 | 1): { base: [number, number]; tint: boolean } => {
    const st = def.states[anim].frames ? def.states[anim] : def.states[0];
    const b = st.base[side] ?? st.base[0];
    return b[1] + def.size * 8 <= art.height('battle') ? { base: b, tint: false } : { base: st.base[0], tint: side === 1 };
  };
  const viewOf = (e: Entity) => { if (!e.view) { const c = new Container(); c.addChild(new Sprite(), new Graphics()); unitLayer.addChild(c); e.view = c; } return e.view as Container; };
  const removeView = (e: Entity) => { (e.view as Container | undefined)?.destroy({ children: true }); e.view = undefined; };
  let siegeTick = 2; let ended = false; let elapsed = setup.resume?.elapsed ?? 0; let paused = false;
  const finish = (winner: 0 | 1) => {
    if (ended) return; ended = true;
    const survivors: [Army, Army] = [{}, {}];
    for (const e of world.with('unit', 'health')) if (alive(e)) { const k = (e as Entity & { kind: Kind }).kind; const s = survivors[e.unit.side]; s[k] = (s[k] ?? 0) + 1; }
    for (const [k, n] of Object.entries(left)) survivors[0][+k as Kind] = (survivors[0][+k as Kind] ?? 0) + (n ?? 0);
    const veterans: [Army, Army] = [{}, {}]; const hp: [number[], number[]] = [[], []];
    for (const e of world.with('unit', 'health')) if (alive(e)) { const k = (e as Entity & { kind: Kind }).kind; hp[e.unit.side].push(e.health.hp / e.health.max);
      if (e.veteran) veterans[e.unit.side][k] = (veterans[e.unit.side][k] ?? 0) + 1; }
    const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 1);
    const broken: Record<number, 1 | 2> = {}; for (const g of gates) if (g.broken) broken[g.building] = Math.max(damage[g.building] ?? 0, 1) as 1 | 2;
    setTimeout(() => onEnd({ winner, survivors, veterans, health: [mean(hp[0]), mean(hp[1])], damage: broken }), 900);
  };
  app.ticker.add((t) => {
    if (paused) return;
    const dt = Math.min(0.1, t.deltaMS / 1000) * (0.4 + setup.speed / 50 * 0.6);
    const pan = (300 + setup.scrollSpeed * 8) * (t.deltaMS / 1000);
    if (keys.has('ArrowLeft')) camera.x += pan; if (keys.has('ArrowRight')) camera.x -= pan; if (keys.has('ArrowUp')) camera.y += pan; if (keys.has('ArrowDown')) camera.y -= pan;
    if (mouse && !drag) { // edge scrolling
      const ramp = (d: number) => (d < EDGE ? pan * (0.35 + 0.65 * (1 - d / EDGE)) : 0);
      camera.x += ramp(mouse.x) - ramp(app.screen.width - mouse.x);
      camera.y += ramp(mouse.y) - ramp(app.screen.height - mouse.y);
    }
    clampCamera();
    elapsed += dt;
    targetingSystem(world); movementSystem(world, dt, passable, doorway); const events: BattleEvent[] = []; combatSystem(world, dt, Math.random, events);
    for (const ev of events) { // FUN_00459ee0 melee, FUN_0045a520 ranged (no death sound found in the EXE)
      if (ev.kind === 'death') continue;
      if (ev.kind === 'veteran') { for (const e of world.with('unit', 'stats', 'health')) if (e.veteran && !upgraded.has(e)) { // promoted: upgraded stats from now on
        upgraded.add(e); const st = statsFor((e as Entity & { kind: Kind }).kind, true); e.health.hp += st.hp - e.stats.hp; e.health.max = st.hp; e.stats = st; } continue; }
      const id = ev.kind === 'melee' ? SFX.melee[Math.floor(Math.random() * SFX.melee.length)]
        : ev.type === 6 ? SFX.catapultFire : ev.type === 7 ? (Math.random() < 0.001 ? SFX.cannonExplode : SFX.cannonFire) : ev.type === 5 ? SFX.juggernaut : SFX.bowFire[Math.floor(Math.random() * 2)];
      if (fogAt(ev.x, ev.y) !== 0) continue; // unseen fights stay quiet
      audio.playAt(id, camera.x + ev.x * camera.scale.x, camera.y + ev.y * camera.scale.y, app.screen.width, app.screen.height);
    } animationSystem(world, dt, sprites, removeView);
    for (const e of world.with('position', 'unit')) { // units that reached the edge leave the field alive
      if (!e.leaving || !alive(e)) continue;
      const ex = exitFor(e); const c = cellOfPx(e.position);
      if (Math.abs(c.x - ex.x) + Math.abs(c.y - ex.y) <= 3) { const k = (e as Entity & { kind: Kind }).kind; left[k] = (left[k] ?? 0) + 1; removeView(e); world.remove(e); }
      else if (!e.path?.length) sendAway(e);
    }
    gates.forEach((g, i) => { if (g.open) return; const c = gateCentre(i);
      for (const u of world.with('position', 'unit')) {
        if (!alive(u) || u.unit.side === gateOwner) continue;
        const d = Math.hypot(u.position.x / CELL_PX - c.x, u.position.y / CELL_PX - c.y);
        // a 2x2 juggernaut stands with its centre a few cells off the wall
        if (u.ram === i && d < 4.5) { g.broken = true; setGate(i, true); audio.play(SFX.juggernaut); }
        // without a juggernaut the enemy batters our gate down slowly: 40 unit-seconds at the gate (design choice)
        else if (gateOwner === 0 && d < 3 && (g.batter += dt) > 40) { g.broken = true; setGate(i, true); }
      }
      if (g.open) for (const u of world.with('unit')) if (u.ram === i) { u.ram = undefined; u.forcedMove = false; u.path = undefined; } });
    // enemy attackers with nothing to fight march on our nearest shut gate (design: the EXE's siege AI is not recovered)
    if (gateOwner === 0 && (siegeTick -= dt) <= 0) { siegeTick = 2;
      const shut = gates.map((g, i) => i).filter((i) => !gates[i].open);
      if (shut.length) for (const u of world.with('position', 'unit')) {
        if (u.unit.side !== 1 || !alive(u) || u.target || u.path?.length || u.leaving || u.flee) continue;
        const i = shut.reduce((a, b) => { const ca = gateCentre(a), cb = gateCentre(b);
          return Math.hypot(ca.x * CELL_PX - u.position.x, ca.y * CELL_PX - u.position.y) <= Math.hypot(cb.x * CELL_PX - u.position.x, cb.y * CELL_PX - u.position.y) ? a : b; });
        const c = gateCentre(i); if (Math.hypot(u.position.x / CELL_PX - c.x, u.position.y / CELL_PX - c.y) < 4) continue;
        u.path = pathToGate(u, i); }
    }
    for (const e of world.with('position', 'unit')) if (e.unit.side === 0 && alive(e)) reveal(e);
    if (fogDirty) drawFog();
    fx.clear();
    for (const p of world.with('projectile')) { if (fogAt(p.projectile.from.x, p.projectile.from.y) === 2 && fogAt(p.projectile.to.x, p.projectile.to.y) === 2) continue; const k = p.projectile.t / p.projectile.duration; const x = p.projectile.from.x + (p.projectile.to.x - p.projectile.from.x) * k, y = p.projectile.from.y + (p.projectile.to.y - p.projectile.from.y) * k - Math.sin(k * Math.PI) * 18;
      fx.circle(x, y, 2).fill(0x222222); }
    for (const e of world.with('position', 'unit')) {
      const def = sprites.get(e.unit.type)!; const { base, tint } = sideBase(def, e.unit.anim, e.unit.side);
      const v = viewOf(e); const s = v.children[0] as Sprite; const g = v.children[1] as Graphics;
      s.texture = art.texture('battle', rect(base[0] + def.size * e.unit.frame, base[1] + def.size * e.unit.dir, base[0] + def.size * (e.unit.frame + 1), base[1] + def.size * (e.unit.dir + 1)));
      s.tint = tint ? 0xff8080 : 0xffffff;
      v.visible = visibleEnemy(e); // enemies show only where the shadow of war is lifted
      v.position.set(e.position.x - def.size / 2, e.position.y - def.size / 2); v.zIndex = e.dying !== undefined ? -1 : e.position.y;
      g.clear();
      if (e.health && alive(e) && e.selected && e.unit.side === 0) { // health only for your own selected units
        const w = def.size === 64 ? 30 : 16, x0 = def.size / 2 - w / 2;
        g.rect(x0, def.size / 2 - (def.size === 64 ? 22 : 14), w, 3).fill(0x000000).rect(x0, def.size / 2 - (def.size === 64 ? 22 : 14), w * (e.health.hp / e.health.max), 3).fill(e.unit.side ? 0xd03030 : 0x30c040);
        g.ellipse(def.size / 2, def.size / 2 + 6, def.size === 64 ? 18 : 10, def.size === 64 ? 9 : 5).stroke({ color: 0x40ff40, width: 1 });
        // help text: mind state light top left (red berserk, blue normal, yellow coward), white top right for veterans
        const top = def.size / 2 - (def.size === 64 ? 22 : 14) - 4; const mind = stanceOf(e);
        g.circle(x0, top, 1.6).fill(mind === 'berserk' ? 0xff3020 : mind === 'coward' ? 0xffe040 : 0x4080ff);
        if (e.veteran) g.circle(x0 + w, top, 1.6).fill(0xffffff);
      }
    }
    if (elapsed > 0.5) { if (!sideCount(world, 1)) finish(0); else if (!sideCount(world, 0)) finish(1); }
  });

  return {
    snapshot: () => ({ county: setup.county, elapsed, gates: gates.map((g) => g.open), fog: btoa(String.fromCharCode(...fog)),
      camera: { x: camera.x, y: camera.y, scale: camera.scale.x },
      units: [...world.with('unit', 'position', 'health')].filter(alive).map((e) => ({ kind: (e as Entity & { kind: Kind }).kind, side: e.unit.side,
        x: e.position.x, y: e.position.y, hp: e.health.hp, dir: e.unit.dir, mind: e.mind, hold: e.hold, veteran: e.veteran })) }),
    status: () => ({ player: sideCount(world, 0), enemy: sideCount(world, 1), selected: selected().length, mode }),
    retreat: () => { if (setup.canLeave) finish(1); },
    command, setPaused: (p) => { paused = p; keys.clear(); mouse = null; },
    setSettings: (speed, scroll) => { setup.speed = speed; setup.scrollSpeed = scroll; },
    /** Minimap: the county's own 128x128 minimap (COUNCIL.ART, rect table DAT_00750a38) with units and the view. */
    drawMinimap: (ctx, w, h) => {
      const mm = art.crop('council', minimapRect(setup.county)); ctx.imageSmoothingEnabled = false; ctx.drawImage(mm, 0, 0, w, h);
      const k = w / (CELL_GRID * CELL_PX);
      ctx.fillStyle = '#000'; for (let x = 0; x < TILE_GRID; x++) for (let y = 0; y < TILE_GRID; y++) if (fog[x * TILE_GRID + y] === 2) ctx.fillRect(x * w / TILE_GRID, y * h / TILE_GRID, w / TILE_GRID + 0.5, h / TILE_GRID + 0.5);
      for (const e of world.with('position', 'unit')) { if (!alive(e) || !visibleEnemy(e)) continue; ctx.fillStyle = e.unit.side ? '#ff3030' : '#40a0ff'; ctx.fillRect(e.position.x * k - 1, e.position.y * k - 1, 2, 2); }
      const s = camera.scale.x; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      ctx.strokeRect(-camera.x / s * k, -camera.y / s * k, app.screen.width / s * k, app.screen.height / s * k);
    },
    centerOn: (fx, fy) => { const s = camera.scale.x; camera.x = -fx * CELL_GRID * CELL_PX * s + app.screen.width / 2; camera.y = -fy * CELL_GRID * CELL_PX * s + app.screen.height / 2; clampCamera(); },
    destroy: () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); host.removeEventListener('wheel', onWheel); host.removeEventListener('gesturestart', onGestureStart); host.removeEventListener('gesturechange', onGestureChange); app.destroy(true, { children: true }); },
  };
}

const minimapRect = (i: number) => (i < 10 ? rect((i % 5) * 128, i < 5 ? 0x96a : 0x9ea, (i % 5) * 128 + 128, i < 5 ? 0x9ea : 0xa6a) : rect((i - 10) * 128, 0xc6e, (i - 10) * 128 + 128, 0xcee));

function freeCellNear(map: CountyMap, open: ((x: number, y: number) => boolean) | null, cx: number, cy: number, taken: Set<string>, size = 1) {
  for (let r = 0; r < 24; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = cx + dx, y = cy + dy;
    let ok = true; for (let a = 0; a < size && ok; a++) for (let b2 = 0; b2 < size && ok; b2++) ok = !isBlocked(map, x + a, y + b2) && (!open || open(x + a, y + b2)) && !taken.has(`${x + a},${y + b2}`);
    if (ok) return { x, y };
  }
  return null;
}

/** Bake the 128x128 tile grid into chunk textures (FUN_0044fe00 draws the same tiles 12x11 at a time). */
function bakeTerrain(app: Application, art: ArtLibrary, map: CountyMap) {
  const terrain = new Container();
  for (let cx = 0; cx < TILE_GRID; cx += CHUNK) for (let cy = 0; cy < TILE_GRID; cy += CHUNK) {
    const chunk = new Container();
    for (let x = 0; x < CHUNK; x++) for (let y = 0; y < CHUNK; y++) {
      const src = tileSource(tileAt(map, cx + x, cy + y));
      const s = new Sprite(art.texture('battle', rect(src.x, src.y, src.x + TILE_PX, src.y + TILE_PX))); s.position.set(x * TILE_PX, y * TILE_PX); chunk.addChild(s);
    }
    const rt = RenderTexture.create({ width: CHUNK * TILE_PX, height: CHUNK * TILE_PX });
    app.renderer.render({ container: chunk, target: rt }); chunk.destroy({ children: true });
    const baked = new Sprite(rt); baked.position.set(cx * TILE_PX, cy * TILE_PX); terrain.addChild(baked);
  }
  return terrain;
}
