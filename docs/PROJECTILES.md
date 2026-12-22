# Projectiles

How the original draws and moves shots, from the EXE's shot code
(`FUN_00455c10`) and its sprite tables, and how the remake follows it. The
code lives in `src/game/battle/projectiles.ts` (rectangles, timing),
`src/game/battle/battle-effects.ts` (effects, drawing order) and
`combatSystem` in `src/engine/units/systems.ts` (flight, misses).

## Sprites

Every sprite is in `BATTLE.ART`, already exported as the `battle` sheet
(`public/assets/{en,nl}/battle-0..2.png`, 640x9367). `ArtLibrary` crops them by
rectangle; no extra asset step is needed.

| Sprite                                    | Rect in the `battle` sheet                                        | EXE source                                                   |
| ----------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| Crossbow bolt, 8 directions               | x 280, y 3680 + 14·dir, 14x14 (dir 0..7, the shot's `+0x118`)     | table `0x7a1300`, filled in `FUN_00454a00`                   |
| Catapult stone                            | (280, 3792)–(287, 3800), 7x8                                      | `FUN_00455c10`, unit type 6                                  |
| Cannonball                                | (280, 3800)–(285, 3805), 5x5                                      | `FUN_00455c10`, unit type 7                                  |
| Cannon muzzle flash and smoke             | x 384 + 32·frame, y 7488 + 32·facing, 32x32, 8 frames x 8 facings | `+0x13c`/`+0x140`, bases `0x7a10f8`=0x180, `0x7a12a8`=0x1d40 |
| Impact: dirt burst                        | x 64·frame, y 8064, 64x64, 8 frames                               | `+0x144`/`+0x148`, `0x7a12f0`=0x1f80                         |
| Impact: smoke cloud (drawn over the dirt) | x 64·frame, y 8000, 64x64, 8 frames                               | `0x7a12cc`=8000                                              |

Directions run 0 = up, then clockwise, like unit facings.

## Flight

- **Position:** `start + (target − start) · step / 4`, in 20 px tiles. The
  step (`+0x104`) goes 0→4, one per battle tick, so every shot takes exactly
  4 ticks (`SHOT_STEPS`), whatever the distance.
- **Paths:** the EXE flies every shot straight. The remake keeps the bolt
  and the cannonball straight and lobs the catapult stone on an 18 px arc
  (`STONE_ARC`), a deliberate choice so the catapult reads as one.
- **Bolt frame:** picked by `+0x118`, set to the shooter's facing (`+0x28`)
  when it fires (`FUN_0045a520` and `FUN_0045ae40`).
- **Misses:** the target tile is the aimed tile plus a random −1..+1 on each
  axis (`FUN_0045ae40`), so a miss flies too and lands near the target. It
  does no damage, and it is kept on the map (the EXE clamps tiles to
  0..255). A hit flies to where the target stood when it was fired at, and
  only harms it if it is still alive on landing. A shot at a wall, tower or
  gate damages the tile it lands on, also after a miss (see
  [`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md#walls-towers-and-gates)).
- **Juggernaut (type 5):** it uses the same shot state for its ram, but
  nothing is drawn and the impact effect is switched off
  (`+0x144 = (type != 5)`).

## Effects

Both effects play 8 frames, one per battle tick.

- **Muzzle (cannon only):** `+0x13c` is set on firing when the type is 7. It
  plays in the shooter's facing row, at a pixel offset per facing: (10,−23),
  (35,−15), (44,11), (35,35), (9,42), (−14,33), (−24,11), (−16,−14). The EXE
  draws the 32 px effect at the cannon's cell × 20 − 6 plus that offset
  (screen x `+0x9a`, the map's `0xa0` less 6, and y − 6), so it is centred
  on the middle of the cannon's first cell plus the offset. The eight
  offsets ring around (10,10), the middle of the cannon's 2x2 cells, where
  its sprite is centred: the flash sits at the barrel's end in every
  facing. It stays where the cannon fired, even if the cannon dies
  meanwhile.

  **Correction:** this note first said the fixed screen offsets were not
  recovered, and the remake put the ring's centre on the cannon's position
  to match the cannon drawn 10 px up and left of where the EXE draws it.

- **Impact (catapult and cannon):** on landing, `+0x144` plays the dirt
  burst with the smoke cloud over it at the target tile, for hits and misses
  alike. `FUN_0045b4d0` also plays it at a catapult's or cannon's own tile
  when it is destroyed. A bolt has no impact.

Shots show unless they fly entirely through unexplored land; effects show
unless they play on unexplored land. Shots in flight are not saved with the
battle.

## Battle tick

The EXE waits `DAT_00492230` ms between battle frames (`FUN_0044f530`). The
Game speed slider sets it in `FUN_00421320`: frames a second =
`trunc(10 + slider * 20/97)` (sliders run 0..97), period = `1000 / fps`. The
default slider 50 gives 20 frames a second, 50 ms; the ends give 10 (100 ms)
and 30 (33 ms), 0.5 to 1.5 times normal. The remake uses
`BATTLE_TICK_SECONDS = 0.05` and `gameSpeedFactor` in `ui/settings.ts`: a shot
flies 0.2 s and an effect lasts 0.4 s at normal speed. The keypad -/+ keys
that change the period by 1 ms in battle (`FUN_0044ba30`) are not ported:
`+`/`-` zoom the view.
