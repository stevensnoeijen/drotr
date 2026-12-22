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
| Double-click | Nothing. | A plain double-click (without Shift or Ctrl) on one of our units selects every unit of that kind in view. | Convenience. |
| Zoom and view size | Fixed 640x480 window on the map. | The battle fills the window. Zoom with the wheel, `+`/`-` or a pinch; pan with a trackpad, or drag with the middle button. | Modern screens. |
| Control groups on the panel | No group UI: the number keys save and recall groups, and nothing on the panel shows them. | Added: one row of ten 15x13 slots (1 to 9, then 0) at panel y 146, directly under the minimap. A slot is dimmed while its group is empty (a group whose members all died shows as empty again) and gold while the selection is exactly that group. Hovering reads "Group 2: 9 men - 2" on the first status line. Click selects the group, Shift+click adds it, Ctrl+click saves the selection to it, as the number keys do; a plain click on an empty slot does nothing. | Shows which numbers hold troops and makes them reachable with the mouse. |
| Click feedback | No order markers. | A fading marker where an order was given, and unit counts in the panel. | Shows that an order was taken. |
| Health of walls, towers and gates | Not shown anywhere. | With the mouse over a wall, tower or gate tile, the panel's first status line shows its health, e.g. "Wall 78%": hit points out of 255, rounded down, 0% once destroyed. A gate's doors read "Gate", counting from 255 down to the 180 hit points where the gate breaks, so 0% once it is broken (drawn open); the wall over them and the castle's towers read "Wall". | Shows how close a wall is to breaking. [Battle engine](EXE_BATTLE_ENGINE.md#walls-towers-and-gates) |
| Walker without a way on | A unit whose way is shut searches again every frame and never gives up, not even when walls or water shut it. | Shut in by units it searches again after 100 frames, or walks on when the cell ahead clears; shut in by the ground it stops there. | Searches that find nothing would use up the path budget all units share, and a crowd at a gate came to a standstill. [Battle engine](EXE_BATTLE_ENGINE.md#formation-walk) |
| Path search limit | A search gives up after 10,000 cells, so a far order over difficult ground can fail. | An order searches the whole map; a unit going round something in its way looks at up to 12,000 cells. | A different search order makes the same number mean something else, and a failed order looks like a bug. [Battle engine](EXE_BATTLE_ENGINE.md#formation-walk) |
| Destination off the map | A follower whose copied path leaves the map stops at the edge for good. | It goes to a cell near its place, on the map. | The original's looks like a bug. [Battle engine](EXE_BATTLE_ENGINE.md#formation-walk) |
| Patrol order | Every unit of ours is set to patrol, selected or not, also when the leader finds no path. | Only the selected units patrol, and nobody when the leader finds no path. | The original's looks like a bug. [Battle engine](EXE_BATTLE_ENGINE.md#formation-walk) |
| Juggernaut targets | Can be ordered at any enemy unit, and among buildings only at the doors of a shut, intact gate. Never looks for a target by itself, but when selected and idle hits any enemy unit next to it. | Among units only attacks siege equipment, also when selected and idle with an enemy next to it; other units show a red X cursor. Among buildings, like the EXE, only rams the doors of a shut gate; when it cannot reach the one it is ordered at, the first gate in its way. | It is a ram, not a soldier. [Battle engine](EXE_BATTLE_ENGINE.md) |
| Siege orders | At each choice the siege AI orders every unit of a type to its place again, also units already there or on their way. | Units already near their place, or walking there, are not sent again; the others are, fighting or running away or not. | Fewer orders for the same outcome. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Siege AI after an empty castle | Notices at a choice that the castle has no defender left, takes another on the next frame and surveys it at the choice after, up to 49 frames later. | Takes another castle and surveys it at the same choice. | Saves a choice spent on an empty castle. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Attacking our own castle | The plain order on a wall sends siege equipment at it, our own walls included. The Attack mode only attacks units. | The plain order attacks enemy walls only; our own are attacked in the Attack mode or with Ctrl held. | Not recorded. [Battle engine](EXE_BATTLE_ENGINE.md) |
| Gate breaking | The shock of a collapse is not shared between a gate's tiles, so a gate can end up half broken. | A gate's doors always break as one. | Not recorded. [Battle engine](EXE_BATTLE_ENGINE.md) |
| Gate and the wall over it | The three doors and the wall over them fall together once any of their six tiles is destroyed. | The doors and the wall over them fall apart from each other, each with its own health. | So the health shown for the wall over a gate and for its doors is what each has left. [Battle engine](EXE_BATTLE_ENGINE.md#walls-towers-and-gates) |
| Broken gate on a stone floor | Shows plain rock. | Shows a broken gate with open doors. | Not recorded. [Battle engine](EXE_BATTLE_ENGINE.md) |
| Roofs of castle houses | A house opens when one of our units stands at its door and stays open. | The roof comes off while the mouse is over the house or one of our units is inside, then returns. | Not recorded. [EXE formats](EXE_FORMATS.md) |
| Leave question | Answered with the Y and N keys only. | Esc also answers no, and Y and N can be clicked on the plate. | Not recorded. [EXE formats](EXE_FORMATS.md) |
| Cheat codes | Typed while paused; they last until the game is closed. | Last for one battle and are not kept in a save. They can also be typed while the main menu is open over a battle. STRONGERSTEEL improves units from the next battle on. | Not recorded. [Battle engine](EXE_BATTLE_ENGINE.md#cheats) |
| Houses in fortifications of styles 3 to 5 | The EXE sets up no houses there, so their walls do not block. | Their roofs and walls work like those of the other castles. | Not recorded. [EXE formats](EXE_FORMATS.md) |
| Catapult stone | Flies in a straight line. | Flies in an arc. | So the catapult reads as one. [Projectiles](PROJECTILES.md#flight) |
| Catapult sound (Dutch) | The Dutch CD has a voice line in place of the launch sound. | Both languages use the English CD's sound. | The voice is out of place on every shot. |

### Campaign

| Feature | Original | Remake | Why |
|---|---|---|---|
| Wounds after an armament upgrade | A hurt unit keeps its hit points when an upgrade raises its type's full hit points, and heals up to the new full. It starts a battle with exactly the hit points it has, fractions included. | A hurt unit keeps its health as a share of its full hit points, so the upgrade raises its hit points with the full. It starts a battle with that share rounded, at least 1. | Simpler: a save can be read without the unit tables. [Campaign rules](CAMPAIGN_RULES.md#wounds-and-veterans-between-battles-fun_0043ebfb-fun_00446db0-fun_00441d4b-fun_0044546c--unit-conditionts) |
| Sultan's attacks | His county keeps every unit it sends: the attackers are copies, so it can send more than it holds. | Only sends units the county has, and they leave it. | Not recorded. [Campaign rules](CAMPAIGN_RULES.md#sultan-attacks-fun_0043e7e7-fun_0043e261--sultan-aits) |
| Council map and reports | An arrow for each of our moves (`FUN_00440207`), none for attacks on us. | Also red arrows for attacks on us, and a pulsing arrow from the county to the neighbour under the mouse while units are picked to move. Our moves use the EXE's arrows where it has one for the pair. | Shows what is about to happen. |
| Troops box of the Movements tab | With more than nine rows of icons a scroller appears beside the box. | The box scrolls like a web page. | Simpler. |

### Menus, saves and start-up

| Feature | Original | Remake | Why |
|---|---|---|---|
| Autosave | - (added by the remake: the original never autosaves; its 8 slots only hold saves made in the Save panel, and Continue only resumes the game still in memory) | Added: saves by itself into slot 0 on every campaign change, every 15 seconds in battle and when Esc leaves a battle for the main menu. On the Load panel slot 0 reads "Autosave" with its date and time, and the Save panel can't overwrite it, so manual saves use slots 1 to 7. After a reload, Continue goes on from it. | A browser tab is easily closed or reloaded. [Campaign rules](CAMPAIGN_RULES.md#saves-and-the-autosave--savets) |
| Autosave option | - | Added: an Autosave switch on the Options screen, on by default, drawn from the panel's own slider art. When it is off, nothing is written to slot 0. | Lets a player turn the autosave off. [Campaign rules](CAMPAIGN_RULES.md#saves-and-the-autosave--savets) |
| Autosave hourglass | - | Added: the council's training hourglass, smaller, in the bottom right corner of the council and battle. Its sand runs while it saves, and hovering it shows when the last save was. Hidden when the option is off. | Shows that the game was saved. [Campaign rules](CAMPAIGN_RULES.md#saves-and-the-autosave--savets) |
| Where saves are kept | Files on disk. | In the browser, so they do not move to another browser or computer. | It runs in a browser. |
| Language | One language per CD. | English or Dutch, chosen in the main menu. Text written for the remake is English only. | One version for both. [Strings](STRINGS.md) |
| Start-up | The logo film plays on every start. Whether the intro follows by itself is unknown. | A "Click to begin" screen, then logo and intro, only the first time. | Browsers block sound before the first click. Why only once is not recorded. |
| Exit | Closes at once. | Asks first. | A web page cannot always close itself. |
| Closing the tab | - | Added: closing or reloading the tab asks first while a campaign has progress since the last Save (a battle played, or a change in the council). Not before a game is started, right after a Save, in a test scenario or once the game is over. | A browser tab is easily closed by mistake. |
| Saving in a battle | Esc's main menu can save in any battle, a Sultan attack on our county included. The save keeps every unit's whole record, its route included, and loading it goes straight back into that battle. | The same, but units come back idle in the middle of the cell they were in: their orders, targets and routes are not kept. | Not recorded. [Campaign rules](CAMPAIGN_RULES.md#saves-and-the-autosave--savets) |
| Stored battle without one side | - | A battle stored (by Esc, Save or the autosave) with no units left on a side is not resumed: it starts afresh from the campaign, instead of ending at once with the battle's film. | Such a store, taken before the armies were deployed or by another version of the remake, would end the battle the moment it resumed. |
| Main menu | - | "Remake" under the title, and an About dialog saying it is fan-made. | Makes clear it is not the original. |
| Build info | - | Added: the build's short git hash and build date and time, in small type in the bottom-right corner of the main menu. | Says which build a screenshot or bug report is from. |
| Test scenarios | - | Extra entries on the Load screen, only in test builds and PR previews. | Testing. |

## 2. Filled in by us

The original's behaviour is **unknown** for everything in this part. If it is recovered later, move
the entry to part 3 or match it and remove the entry.

| Feature | What the remake does | What we do not know |
|---|---|---|
| Cannon muzzle flash | Placed at the barrel's end by fitting. | The exact offset on screen. [Projectiles](PROJECTILES.md#effects) |
| Where an army stands | Armies arrive in a tight block, in rows of 8. | The original's spacing. |
| Gates of fortifications of styles 3 to 5 | Have a gate that opens once damaged and breaks as a whole, its doors sharing hits like the other gates. | The EXE gives these styles no gate site (`FUN_0040f1b0`), so what its gate code does there is not known. [Battle engine](EXE_BATTLE_ENGINE.md) |
| Siege of fortifications of styles 3 to 5 | Idle attackers go for our nearest shut gate: siege equipment attacks it, the others wait before it. | The siege AI has no layout or gate site for these styles, so what it does there is not known. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Siege AI inside the outer walls | Only the strongholds with two gates go for their inner gate once the outer one is broken; a castle with one gate keeps to it. | The EXE also marks a castle with one gate as entered, and then reads the state of a second gate the castle does not have; what it finds there is not traced. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Siege AI after loading a battle | Takes a castle and a way in afresh, and its clock starts again. | Whether the EXE's save keeps the AI's castle (`0x788000`), way in (`0x496ee8`) and counter (`0x7a0ee8`) is not traced. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Units the siege AI sends to one place | Spread over the free cells around it. | How the EXE's move order (`FUN_004593f0`) places several units sent to the same cell is not traced. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Garrisons in castles | Strongholds and fortifications get a mixed garrison; one or two towers are manned by a group of five. | How the original spreads them inside. [Campaign rules](CAMPAIGN_RULES.md#sultan-garrisons-fun_0043e597-fun_0041a110-fun_00417180--garrisonts-sultan-aits) |
| Council music after the main menu | Every time the council is shown after another screen (a battle, the main menu) counts as an opening of the council and plays the next of its tracks. | Which ways back into the council run its set-up `FUN_0043c9b0` (one caller, `0x43cc0d`), and so pick the next track, is not traced. [EXE formats](EXE_FORMATS.md#track-7-fun_00423c60) |
| Council graph box | The smoothed curves are drawn in the remake's graph grid, inset 4 px horizontally and 3 px vertically. | The box the EXE passes to `FUN_0041cd60` (call site `0x440f38`) was not recovered. [Campaign rules](CAMPAIGN_RULES.md#council-graph-fun_0043ebfb-fun_0041cd60-fun_0041bed0) |

## 3. Known gaps

Not choices, just not done (yet). A ticket is linked where there is one.

### Fighting

| Feature | Original | Remake | Status |
|---|---|---|---|
| Siege AI | Besieges a manned tower nearer than the castle, and with no manned castle hunts our units. Its move-closer orders also pass over units in states 8 and 0xb. | Moves up, deals with our units before the gate and our crossbowmen, storms in and goes KAMIKAZE as the original does, but manned towers draw no attack, and with no manned castle idle attackers go for our nearest shut gate and wait before it. The remake has no states 8 and 0xb, so the move-closer orders pass over walking units only. | No ticket. [Battle engine](EXE_BATTLE_ENGINE.md#the-siege-ai) |
| Chasing | Never gives up because of distance, whatever the stance. A unit keeps after its target until it dies or no path leads to it; while closing in, an unselected unit switches to the nearest enemy within its detection range every 16 frames. Targets the player gave are treated the same; only selection keeps one. | A unit that picked its own target gives up at 1.6 times its detection range (berserkers never do); one the player gave is kept. A chasing unit never switches to a nearer enemy. | No ticket. [Battle engine](EXE_BATTLE_ENGINE.md#chasing-order-9) |
| Hitting back | Idle units react to crossbow bolts, and their neighbours join in on any shot. | Units react to melee hits only. | Waiting for a decision. [Battle engine](EXE_BATTLE_ENGINE.md#damage-0x45ba10) |

### Orders and controls

| Feature | Original | Remake | Status |
|---|---|---|---|
| Manoeuvre | `M` (or the button) and a click add a route point for the selected units, up to 18; Backspace deletes the last one and Enter sets off. Each unit walks to the points in turn. | `M` (or the button) and a click add a point, up to 18; Backspace deletes the last one and Enter sets off, with the same keys. One list of points is shared by all selected units (the original keeps one per unit). A new move order, Stop, Guard or Flee cancels a route; the original lets a unit sent elsewhere carry on to its next point (inferred). Route walkers are not turned on enemies that come into range, as the original's are (inferred). | [Battle engine](EXE_BATTLE_ENGINE.md#the-manoeuvre-order) |
| Held-up units and enemies | A unit that is not selected looks for enemies whenever it is held up on its way, also behind a friend. | Only while it has no way on. | No ticket. [Battle engine](EXE_BATTLE_ENGINE.md#formation-walk) |
| Deselect all (Ctrl+Space) | Deselects every unit (not in the help text). | Nothing. | No ticket. |
| Number of a group never assigned | Deselects every unit: the group table starts empty, and a digit copies its group over the selection. | The selection stays as it is. | No ticket. |
| Alt | Scrolls with the mouse. | Makes scrolling at the edge faster. | No ticket. |
| Other keys | F1 help, F12 screenshot; keys for the main menu. | Missing. | No ticket. |
| Pause at the end of a battle | PAUSE still pauses in the 50 frames between the last unit of a side falling and the end of the battle. | PAUSE does nothing then. | No ticket. [EXE formats](EXE_FORMATS.md) |

### Battle view

| Feature | Original | Remake | Status |
|---|---|---|---|
| Bodies out of sight | A body shows only on land in sight (`FUN_004559b0`), and a dead unit keeps revealing with its sight minus a counter (unit `+0x138`) / 10 until that drops below 1 (`FUN_004571c0`, 0x4571c0; when that counter starts is not settled). | Dead units see nothing, and our own units' bodies stay drawn on land out of sight. | No ticket. Left alone on purpose: hiding bodies without the fading sight would make a lone unit's body vanish the moment it dies. The units' own sight and explore ring follow the EXE. [EXE formats](EXE_FORMATS.md#shadow-of-war-fog) |
| Shape of the sight | Sight and the explore ring are read as a rounded square (inferred from the tile fills; not settled). | Both are a bubble of the same radius: the tiles within radius + 0.5 of the unit's tile (`FogGrid.reveal`, `FogGrid.explore`), so no edge ends in a lone tile. | No ticket. The EXE's exact shape is only inferred, so the rounded bubble is our own choice. [EXE formats](EXE_FORMATS.md#shadow-of-war-fog) |
| Castle on the battle minimap | The minimap is drawn from the battle's own tiles (`FUN_0044fc40` reads the same tile array as `FUN_0044fe00`), so the castle and its state show. Known land takes the palette colour nearest half its brightness (`MiniMap.wg`). | Shows the county's council minimap without the castle, with known land darkened by half-transparent black. | No ticket. [EXE formats](EXE_FORMATS.md#shadow-of-war-fog) |

### Campaign

| Feature | Original | Remake | Status |
|---|---|---|---|
| What our troops keep between battles and visits | Each unit's whole record: also its order, route and facing. | A unit comes back idle, with no order or route, on the cell it was passing through, and facing the default way. Its place, post, stance, wounds and blows are kept. | No ticket. [Campaign rules](CAMPAIGN_RULES.md#troops-places-between-battles-fun_0044a4e0-fun_00448cbd-fun_004415b1--statets-garrisonts) |
| Places of the troops that fell or left | Each unit keeps its own place, so only the places of the units that fell or left are empty in the next battle. | Units are counted per kind: those left take their kind's places in order, so the last places of each kind are the empty ones. | No ticket. [Campaign rules](CAMPAIGN_RULES.md#troops-places-between-battles-fun_0044a4e0-fun_00448cbd-fun_004415b1--statets-garrisonts) |
| Where new troops stand | Troops trained in a county of ours, or arriving there, stand in the courtyard of its stronghold, else its fortification, else at a point set for each county. | Around the first fortification of the county, else its stronghold, else near the edge the attack comes from. A whole army with no places kept from an earlier battle there (a save from before they were kept, or a county taken with "auto") is placed like a garrison: in towers, at the camp spots and around the castle. | No ticket. [Campaign rules](CAMPAIGN_RULES.md#troops-places-between-battles-fun_0044a4e0-fun_00448cbd-fun_004415b1--statets-garrisonts) |
| Where the Sultan's troops stand | His troops also start a battle where the last battle in that county left them. | His troops are placed anew in every battle. | No ticket. [Campaign rules](CAMPAIGN_RULES.md#troops-places-between-battles-fun_0044a4e0-fun_00448cbd-fun_004415b1--statets-garrisonts) |
| Spies in the Sultan's attacks | Each attack also brings spies, as many as the swordsmen it could still have drawn. They never fight, but when he takes the county our spies' army report of it shows them, until he raises its garrison anew. | His attacks bring no spies. | No ticket. Probably a slip in the EXE: the spy count is read from where it keeps the swordsmen. [Campaign rules](CAMPAIGN_RULES.md#sultan-attacks-fun_0043e7e7-fun_0043e261--sultan-aits) |
| Game in memory after victory | The End film plays at the next weekly turn and the game stays in memory: Save and Continue keep working. | The won game counts as over: Save is greyed and New Game asks first. Only a lost game is dropped without asking (the original does that at game over). | Not traced beyond the film. [Campaign rules](CAMPAIGN_RULES.md#event-messages-fun_00433de7-fun_004333ae-fun_0042713f) |
| Our units in a county the Sultan holds | Count as an army left when the game over is checked. | Not counted: a county's army always belongs to its owner, so a county the Sultan holds has none of ours. | No such units exist in the remake's model. [Campaign rules](CAMPAIGN_RULES.md#event-messages-fun_00433de7-fun_004333ae-fun_0042713f) |
| Order of the troop icons | The Movements tab shows a county's army records in the order they joined it, kinds mixed. | Grouped by kind: the county's own records, then those on the march. | No ticket. The remake counts the units of a county per kind. |
| Other castles lit during an upgrade job | The Constructions minimap keeps lighting every castle that can still become the selected architecture while an upgrade runs (`FUN_004251a9` mode 1 has no job check). | Only the castle being upgraded stays lit: the kind and number selection is not kept while a job runs. | Gap left for later. [Formats](EXE_FORMATS.md) |
| Opening and weekly log messages | The EXE has no such text in the Accounts scroll. | The remake writes them itself and wraps them to the text column of the scroll; the EXE's own event texts keep their lines. | No ticket. |

### Music

| Feature | Original | Remake | Status |
|---|---|---|---|

### Options

| Feature | Original | Remake | Status |
|---|---|---|---|
