# REA usage log (rea-agents 6.10.1, Ghidra 12.2, Temurin JDK 25.0.5.1)

Times are wall-clock, approximate.

## Step 1 — engine install (~10 min)
- Ghidra 12.2 + JDK into rea-trial/tools/, env vars passed only to `npx rea-agents` CLI calls. No global config changed.
- FAIL/workaround: the task assumed JDK 21+; `rea doctor` flagged `ghidra-java: config_drift — accepted a 64-bit full JDK 25 or newer`. Clear remediation; swapped to JDK 25. Doctor then healthy for all ghidra-* checks.
- MCP server registration (~/.claude.json) NOT edited (needs user approval); all deep analysis ran via CLI instead.

## Step 2 — format recovery
- WIN: `rea decompile-all DRACULA.EXE --provider ghidra` -> 741 pseudocode files (126 externals) in 90 s, one command. Grepping this local dump was the main workflow from here on (much cheaper than per-call MCP round-trips).
- WIN: .ART loader found in minutes by grepping Ghidra string labels (`s_Art_Battle_art_…`) in the dump; header check in FUN_0041e250 revealed PCX immediately. (`file(1)` would have said the same — REA's own `inspect-artifact` could not.)
- WIN: .MAP loader FUN_0044a1e0 gave exact block sizes; consumer functions gave dimensions, ordering and the obstacle bit. ~15 min total.
- PARTIAL: tile RECT table initialiser not located (this-relative offsets are hard to xref via grep; no typed struct). Tile atlas layout inferred visually instead.
- WIN: unit sprite tables extracted from literal initialiser FUN_00454a00 by parsing the pseudocode text; contact sheet verified.
- FAIL/limit: per-call `decompile`/`xrefs` via CLI re-imports into Ghidra each process (~90 s) since MCP wasn't configured with GHIDRA_INSTALL_DIR; decompile-all + grep was the workaround.
- Noise: every pseudocode file carries ~2 KB of identical limitation boilerplate.
- Step 2 time: ~45 min.

## Step 3 — browser game (~25 min, no REA involvement)
- rea-trial/game: React 19 + Pixi 8.23 + miniplex 2 + Vite 8 + TS + Vitest, scaffolded from scratch.
- `npm run assets` reuses tools/decoders (PCX → PNG pages, colour key 37 → transparent; .MAP copied raw and decoded in the browser by src/formats/map.ts).
- Works: all 12 counties render (128×128 tiles baked into 64 chunk textures); obstacle overlay (bit 0x40000); 30 units of 5 sprite types drawn
  from the sprite tables REA recovered; box/click select; right-click move with A* over the 256×256 cell grid; square formation; walk animation; pan/zoom.
- Checked in a browser: map and units render, 6 units were selected and walked around obstacles (work/out/game-brasov.png). tsc, vitest (7 tests) and the build pass.
- Not done: combat, AI, buildings (BUILDING.MAP), UI art from MENU.ART, audio (.WG), Smacker cinematics, campaign/county logic.
- Guessed, not proven by REA: tile atlas layout, direction-row order, what the sprite states mean, side-1 sprite rows that fall past the image end.

## Verdict
- Total ≈ 1h20m of agent time. REA (Ghidra via decompile-all) did the essential part in 90 s; the rest was grep plus reading pseudocode.
- Useful: one command decompiles everything into stable address-named files; doctor gives exact remediation; every file carries provenance.
- Weak: no help with custom data formats (inspect-artifact fails on .ART/FILES.BIN and mislabels .MAP); no struct recovery for this-relative
  fields, so table initialisers had to be found by grepping for patterns; each CLI call re-imports into Ghidra (no persistent session without the MCP env);
  lots of repeated boilerplate per output. The MCP path (xrefs, trace, analyze_function) was not tried, because the server wasn't started with GHIDRA_INSTALL_DIR.

## Phase 2 — full game (menu, council, battle, saves) (~1h15m)
- Same workflow: grep the decompile-all dump; read static tables with a 40-line PE reader (pe.py) — REA has no "read typed table" helper over the CLI that was cheaper than this.
- WIN: literal-initialiser functions (FUN_00424e61, FUN_004316e4, FUN_00415550, FUN_00431fc2) gave entry points, arrows, council map pieces and UI rects almost for free; the county map reassembled perfectly from FUN_00415550 offsets.
- WIN: end-of-week FUN_0043ebfb exposed income tables, training timers, unit cost tables and the calendar in one function.
- PARTIAL: Ghidra splits functions mid-body (e.g. FUN_004316e4's zeroing loop printed after the literals), and table bases indexed as `county*12+n` had to be solved by a symmetry search — REA gave no struct/array typing.
- PARTIAL: stat-table semantics inferred from UI column labels + call sites; damage formula, AI and events not recovered (time-boxed).
- No REA involvement in the browser game itself.

## Updated verdict
REA's value here was almost entirely "Ghidra, headless, one command, with provenance". The bulk of the reverse engineering was
human-style grep/read over pseudocode plus small scripts. For data-heavy 90s games, literal initialisers and static .data tables
carry most of the game design, and REA surfaced them only indirectly. A typed-table / struct-recovery feature, or an MCP session
with GHIDRA_INSTALL_DIR so xrefs/trace work without re-importing, would be the biggest improvements.

## Phase 3 — text fidelity + Fagaras opening (~40 min)
- Same grep-over-decompile workflow. Found the GDI font creation (FUN_0041d5b0), text routine (FUN_0041b640), council object constructor call with all panel rects, the new-game chain (FUN_00415550 → FUN_00415320/FUN_004152d0/FUN_00414790) and the BUILDING.MAP loader in ~20 min.
- PARTIAL: the building tile mask (per-tile hit points) wasn't recovered; a flood fill from the template edge approximates it.
- Lesson: the first pass laid UI text out by eye; every coordinate needed was already in the decompile (FUN_0041b640 call sites). Searching call sites of the text routine first would have avoided the misalignment.

## Phase 4 — pathfinding fix, AI range, cursors (~25 min)
- Bug was mine, not REA's: the A* node cap plus a "walk straight at it" fallback let units cross walls/trees. Rewritten with typed arrays (full 256×256 search), blocked goals retargeted to the nearest free cell, no fallback. Browser check: 920 position samples, 0 on blocked cells.
- Cursor sprites found in ~5 min by grepping blits at the mouse position (DAT_0058fcc8/cc) in the decompile.

## Phase 5 — intro video, HUD and camera (~25 min)
- Intro: only CINEMA/INTRO.CIN is on the CD (the EXE also names Logo/Hang/Flag/Tower/Strong/End.cin, absent). Smacker v2 640×240 line-doubled, 14 fps, 22 kHz mono; played at startup via FUN_00415c80 → FUN_004238a0 → FUN_00423460. REA has no Smacker support; converted with a local static ffmpeg 7.0.2 (rea-trial/tools/ffmpeg) to WebM at asset-build time (~3 min).

## Phase 6 — collisions, real blocking, towers, battle UI (~45 min)
- Big lesson: the cell grid was transposed since phase 2. A visual check ("red dots line up with cliffs") looked plausible and every later test used the same wrong data, so "0 units on blocked cells" passed while units walked through trees. A statistical check (does blocked-ness follow the tile?) settled it in one query, and FUN_004222f0's `x*0x100+y` confirmed it. Verify layouts against an independent signal, not just a rendered overlay.
- The decompile also gave the EXE's own walkability mask (0x4ffff incl. unit occupancy), the 2×2 footprint of large units, the garrison/tower placement chain and the battle-panel buttons; all were found by grepping for constants within ~15 min.

## Phase 8 — sound and music (~30 min)
- .WG turned out to be plain WAV (header check, no RE needed). The useful RE was the id table (load order in FUN_00424400) and the call sites, which give each event its sound: found by grepping constant arguments of the four play functions.
- Music is CD-DA via MCI; the CD copy has no audio tracks, so the game supports ripped tracks via MUSIC_DIR but ships silent. (Repo's own converted sounds were deliberately not used — clean-room rule.)
- Correction: FUN_00459970 was first labelled "death cry" from its per-unit-type switch alone; checking its callers (only the order handlers) showed it is the order acknowledgement. Lesson repeated: confirm a function's meaning from its call sites, not its body.

- Stances: grepping the decompile dump for the button switch (cases 8/9/10 with the selected-unit counter) found the stance field (+0x14) in one step; grepping `+ 0x14) == 2` then led to the hit and attack handlers. No new REA run was needed; the earlier `decompile-all` dump was enough.
