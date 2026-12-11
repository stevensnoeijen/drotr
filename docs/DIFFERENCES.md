# Where the remake differs from the original

What a player notices when the remake and the original 1997 game are played side by side.
Features start from what `DRACULA.EXE` does (see [`AGENTS.md`](../AGENTS.md)); this page lists
where the remake does something else:

1. [Changed or added on purpose](#1-changed-or-added-on-purpose)
2. [Filled in by us](#2-filled-in-by-us): the original's behaviour is not known, so we chose something
3. [Known gaps](#3-known-gaps): we know, or partly know, what the original does and have not matched it yet

Anything not listed is meant to match the original. "Not recorded" means nobody wrote down why we
chose it; "unknown" means we have not found out what the original does.

**Keeping it up to date:** a change that differs on purpose adds or updates its entry here in the
same PR, and a change that restores the original's behaviour removes it. Keep entries short and put
the details and addresses in the doc an entry links to. Internal differences a player cannot notice
do not belong here.

## 1. Changed or added on purpose

### Battle

| Feature | Original | Remake | Why |
|---|---|---|---|
| Mouse orders | Left click gives the order, right click deselects. | Left click selects (empty ground deselects), right click gives the order. | Not recorded. |
| Double-click | Nothing. | On one of our units selects every unit of that kind in view. | Convenience. |
| Zoom and view size | Fixed 640x480 window on the map. | The battle fills the window. Zoom with the wheel, `+`/`-` or a pinch; pan with a trackpad, or drag with the middle button or Shift. | Modern screens. |
| Click feedback | No order markers. | A fading marker where an order was given, and unit counts in the panel. | Shows that an order was taken. |
| Juggernaut targets | Can be ordered at any enemy. Never looks for a target by itself. | Only attacks siege equipment and castle gates; other targets show a red X cursor. | It is a ram, not a soldier. [Battle engine](EXE_BATTLE_ENGINE.md#target-acquisition-around-0x4574c7) |
| Roofs of castle houses | A house opens when one of our units stands at its door and stays open. | The roof comes off while the mouse is over the house or one of our units is inside, then returns. | Not recorded. [EXE formats](EXE_FORMATS.md) |
| Catapult stone | Flies in a straight line. | Flies in an arc. | So the catapult reads as one. [Projectiles](PROJECTILES.md#flight) |
| Catapult sound (Dutch) | The Dutch CD has a voice line in place of the launch sound. | Both languages use the English CD's sound. | The voice is out of place on every shot. |

### Campaign

| Feature | Original | Remake | Why |
|---|---|---|---|
| Let the captains decide | Every battle is fought by hand. | A battle can be resolved at once from the armies' strength, with a bonus for the defender. | Lets a player skip battles. [Campaign rules](CAMPAIGN_RULES.md#auto-resolve) |
| Sultan's attacks | Can send more units than his county holds (inferred). | Only sends units the county has. | Not recorded. [Campaign rules](CAMPAIGN_RULES.md#sultan-attacks-fun_0043e7e7-fun_0043e261--sultan-aits) |
| Choosing a bridge | One or three style buttons; the game picks the piece. | Every piece of an available price tier can be picked. | Not recorded. |
| Council map and reports | No arrows for attacks on us. | Red arrows for attacks, a pulsing arrow for a planned move, and a weekly summary in the Accounts scroll. | Shows what is about to happen. |
| Battle announcements | Short "Prepare for battle!" and "We're under attack!" messages. | Own dialog with both armies and the choice above, and an own victory or defeat screen. | The dialog offers the choice to resolve the battle. |

### Menus, saves and start-up

| Feature | Original | Remake | Why |
|---|---|---|---|
| Esc | Goes straight to the main menu and keeps the battle for Continue. | Opens an in-game menu with Continue, Options, Save, Load and Main menu. | Not recorded. |
| Autosave | None, only the 8 save slots. | Also saves by itself on every campaign change and every 15 seconds in battle, with its own entry on the Load screen. | A browser tab is easily closed or reloaded. |
| Where saves are kept | Files on disk. | In the browser, so they do not move to another browser or computer. | It runs in a browser. |
| Language | One language per CD. | English or Dutch, chosen in the main menu. Text written for the remake is English only. | One version for both. [Strings](STRINGS.md) |
| Start-up | The logo film plays on every start. Whether the intro follows by itself is unknown. | A "Click to begin" screen, then logo and intro, only the first time. | Browsers block sound before the first click. Why only once is not recorded. |
| Exit | Closes at once. | Asks first. | A web page cannot always close itself. |
| Main menu | - | "Remake" under the title, and an About dialog saying it is fan-made. | Makes clear it is not the original. |
| Test scenarios | - | Extra entries on the Load screen, only in test builds and PR previews. | Testing. |

## 2. Filled in by us

The original's behaviour is **unknown** for everything in this part. If it is recovered later, move
the entry to part 3 or match it and remove the entry.

| Feature | What the remake does | What we do not know |
|---|---|---|
| Battle animation speed | 10 steps a second for shots and effects. | How many steps a second the original runs. [Projectiles](PROJECTILES.md) |
| Cannon muzzle flash | Placed at the barrel's end by fitting. | The exact offset on screen. [Projectiles](PROJECTILES.md#effects) |
| Chasing | A unit that picked its own target gives up at 1.6 times its detection range; berserkers never do. | Whether and when a unit gives up. |
| Attackers in a siege | Every 2 seconds, attackers with nothing to fight march on our nearest shut gate. | How the Sultan's army picks its way into a castle. |
| Where an army stands | Armies arrive in a tight block, in rows of 8. | The original's spacing. |
| Two missing arrival points | Giurgiu to Braila and Ostrov to Giurgiu arrive at the map edge facing the neighbour. | The original has no point for them; what it does then is not traced. [EXE formats](EXE_FORMATS.md#open-questions) |
| Garrisons in castles | Strongholds and fortifications get a mixed garrison; one or two towers are manned by a group of five. | How the original spreads them inside. [Campaign rules](CAMPAIGN_RULES.md#sultan-garrisons-fun_0043e597-fun_0041a110-fun_00417180--garrisonts-sultan-aits) |

## 3. Known gaps

Not choices, just not done (yet). A ticket is linked where there is one.

### Fighting

| Feature | Original | Remake | Status |
|---|---|---|---|
| Damage | Attack plus a random 1 to 6 (melee) or 1 to 10 (shots), minus defence. Can be nothing. | A fixed amount per hit, at least 1. | [#460](https://github.com/stevensnoeijen/drotr/issues/460) |
| Defence and walking speed | Two separate unit values. | The two are swapped, also in the Training table, and knights get double speed to make up for it. | [#460](https://github.com/stevensnoeijen/drotr/issues/460) |
| Badly hurt units | One point slower below 25% health; catapults and cannons do not slow down. | Half speed below 35% health, all units. | [#460](https://github.com/stevensnoeijen/drotr/issues/460) |
| Veterans | After more than 15 blows or shots a soldier does 1.25 times the damage. | After 3 kills a unit gets the stats of the next armament level. | No ticket. [EXE formats](EXE_FORMATS.md) |
| Firing reach and reload | Own tables for each. | The reload table is used as reach, and reload times are fixed per kind of unit. | No ticket. [Battle engine](EXE_BATTLE_ENGINE.md#target-acquisition-around-0x4574c7) |
| Selected units | Only attack enemies right next to them. | Look for enemies like any other unit. | No ticket. [Battle engine](EXE_BATTLE_ENGINE.md#target-acquisition-around-0x4574c7) |
| Hitting back | Idle units react to crossbow bolts, and their neighbours join in on any shot. | Units react to melee hits only. | Waiting for a decision. [Battle engine](EXE_BATTLE_ENGINE.md#damage-0x45ba10) |
| Damage to castles | Juggernauts, catapults and cannons break gates, walls and towers bit by bit. | A juggernaut opens a gate on arrival, enemies batter our gate open in time, and walls and towers cannot be damaged. | [#421](https://github.com/stevensnoeijen/drotr/issues/421) |
| Walls of castle houses | Block units. | Units walk through them. | [#456](https://github.com/stevensnoeijen/drotr/issues/456) |
| Team flag | On catapults and cannons. | Missing. | [#340](https://github.com/stevensnoeijen/drotr/issues/340) |

### Orders and controls

| Feature | Original | Remake | Status |
|---|---|---|---|
| Manoeuvre | Give units a route of several points. | The button is disabled. | No ticket. |
| Flee | The selected units run a short way from the enemies around them. | They walk to the edge and leave the battle. | No ticket. [EXE formats](EXE_FORMATS.md) |
| Leave | After a question, the whole army gives up the battle and goes to a neighbouring county of ours. | Same as Flee: only the selected units leave. | No ticket. |
| Council button | Locked while a battle is undecided (inferred). | Ends the battle as lost, without asking. | No ticket. |
| Formation | Units follow the path of one leader; a button switches it on and off. | Units keep to a square, and nothing on screen shows whether it is on. | No ticket. |
| Orders on the minimap | Clicking it with units selected sends them there. | It only moves the view. | No ticket. |
| Selecting units | Shift or Ctrl with a click or drag adds or removes. Ctrl+A selects all, Ctrl+V all in view. | Missing. | No ticket. |
| Select a kind (Ctrl+letter) | Adds to the selection. | Replaces the selection. | No ticket. |
| Invert selection (Ctrl+Backspace) | Units in view only; with Shift, all units. | Always all units. | No ticket. |
| Shift+number | Adds the group to the selection. | Adds the selected units to the group, as the game's own help text says. | No ticket. |
| Alt | Scrolls with the mouse. | Makes scrolling at the edge faster. | No ticket. |
| Other keys | Pause, F1 help, F12 screenshot; R, U and B in Constructions; keys for the main menu. | Missing. | No ticket. |
| Cheat codes | Typed while paused. | Missing. | [#394](https://github.com/stevensnoeijen/drotr/issues/394) |

### Campaign

| Feature | Original | Remake | Status |
|---|---|---|---|
| Starting stock | 50 gold, 10 material, 50 men, 20 food. | 60 gold, 10 material, 20 men, 80 food. | No ticket. [EXE formats](EXE_FORMATS.md) |
| Income from buildings | A finished fortification raises all the county's income by 5% to 10%, a stronghold by 20% to 45%. Bridges and towers add nothing. | Every kind adds a fixed amount of gold, material or men, bridges and towers included. | No ticket. [EXE formats](EXE_FORMATS.md) |
| Repair price | Follows the exact damage. | Damaged counts as half and ruined as all of it. | Needs real damage, [#421](https://github.com/stevensnoeijen/drotr/issues/421). |
| Upgrading buildings | Choose which type to upgrade to. | Takes the next size, and only for buildings we built. | No ticket. |
| Visiting a county | Go there outside battle to place the troops, who stay where they are put. | Missing: each battle places the army anew. | No ticket. |
| Wounds and veterans | Kept for each unit between battles. | Kept as an average and a count for each county. | No ticket. |
| Spies' map | Also shows enemy troops on the minimap, according to the help text. | Only shows the land. | No ticket. |
| Field camps of garrisons | Some camps get a larger share of the garrison. | All camps share equally. | No ticket. [Campaign rules](CAMPAIGN_RULES.md#sultan-garrisons-fun_0043e597-fun_0041a110-fun_00417180--garrisonts-sultan-aits) |
| Losing the game | When none of our units are left in any county after a battle. | When we hold no county and have no attack under way. | No ticket. |
| Moving troops | Click the troops to move. | Number boxes and a list of counties. | No ticket. |
| Roofs in the constructions preview | Shown. | Missing. | [#462](https://github.com/stevensnoeijen/drotr/issues/462) |

### Options

| Feature | Original | Remake | Status |
|---|---|---|---|
| Brightness, colour and contrast | Apply everywhere (inferred). | Do not affect the battle. | No ticket. |
| Game speed | About 0.5 to 1.5 times normal. | 0.4 to 1.6 times normal. | No ticket. |
