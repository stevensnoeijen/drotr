# How the original game is reverse-engineered

The remake matches *Dracula: Rise of the Dragon* (1997) by reading what the shipped
game does, not by guessing from play. This page explains where those facts come from,
how they are written down, and how to check or extend them.

## What we work from

- **The game CD** (`DRACULA.EXE`, `.ART`, `.MAP`, `.WG`, `FILES.BIN`, ...). It is not
  in the repository; see [`ASSETS.md`](./ASSETS.md) for where to put your copy.
- **Two builds of the EXE.** Most research uses the **English** build. Some notes
  (for example [`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md)) were made on the
  **Dutch DeAgostini OEM** build. Their section virtual addresses are the same, but
  data after the string tables shifts because the Dutch text is longer. Code
  addresses usually line up; data addresses often don't. Always say which build an
  address is from, and anchor on code patterns rather than raw constants.

No original code or data is committed. Docs describe behaviour, layouts and
constants; decoded assets are produced locally by scripts.

## Tooling

- **REA** (`rea-agents`, reverse-engineering agents),
  driven by Claude Code, on top of **Ghidra**. REA runs as an MCP server
  (`open_binary`, `procedure_pseudo_code`, `xrefs`, `search_strings`, ...) or from
  the CLI.
- **`decompile-all` + grep** is the workhorse: `rea decompile-all DRACULA.EXE
  --provider ghidra` writes the pseudocode of every function (about 740) to one file
  per function, named by address (`FUN_0043ebfb`). Grepping that dump for strings,
  constants and calls is faster than one tool call per question. The dump is not
  committed; regenerate it.
- **Setup.** `npm run setup:re` downloads Ghidra 12.2 and a JDK 25 (Temurin) into the
  gitignored `.tools/` directory, checking each archive's SHA-256, and does nothing
  for what is already there (Linux x86_64 only). Then `npm run rea -- doctor` should
  report `ghidra` as `healthy`. `scripts/rea.sh` runs REA with `GHIDRA_INSTALL_DIR`,
  `JAVA_HOME` and `REA_GHIDRA_CHECKPOINT_DIR` (so renames and comments survive closing
  a binary) pointing into `.tools/`; the committed `.mcp.json` registers the `rea`
  MCP server through it, so Claude Code needs no per-user env. `npm run decompile`
  regenerates the dump of `.cd-en/DRACULA.EXE` into `.tools/decompiled/` (a few
  minutes).
- **Only Ghidra is used.** REA also lists `hopper`, `ida` and `kuna`; they need
  licences or don't handle PE files, so they are not set up (`rea doctor` reporting
  `hopper` as missing is expected).
- **Small TypeScript readers** for static tables in the EXE (a PE section/offset reader
  and an x86 literal-initialiser reader) and for the custom file formats, in
  [`scripts/assets/`](../scripts/assets) (`exe/` for the EXE tables). `npm run assets`
  runs them and writes `public/assets/gamedata.json`, `unit-sprites.json` and
  `sound-ids.json`.
- **Runtime checks** where reading isn't enough: watching live values in the running
  original (for example a unit's order pointer before and after a move), or patching
  a constant to see what changes.

[`EXE_FORMATS.md`](./EXE_FORMATS.md) lists every fact recovered for the data formats,
the campaign data and the UI, with its source address, how sure it is, and the open
questions that are left. The sections below cover the method.

## How a fact is found

1. **Find an entry point.** A string the feature shows (`s_Art_Battle_art_...`, a
   cheat code, a menu label), an imported API (`mciSendString`, `CreateFontA`), or a
   file name. Its cross-references lead to the code that uses it.
2. **Read the function's pseudocode.** Name globals and struct fields as you go
   (`unit+0x188` = unit type). Ghidra recovers no structs for `this`-relative fields,
   so offsets are collected by hand across functions.
3. **Follow callers and callees** until the behaviour is complete: who calls the
   damage routine, with which arguments, under which checks.
4. **Read the tables.** Many rules are literal initialiser functions or static arrays
   (sight per unit type, income, unit costs); read their values from the EXE.
5. **Cross-check.** Confirm in the other build, in a second code path, or at runtime.
   Ghidra sometimes splits a function mid-body, so a "missing" call may live in a
   split-off tail (this is how retaliation was first missed in the battle notes).

## How it is written down

Each doc in `docs/` that comes from the EXE (`EXE_FORMATS.md`, `MAP_FORMAT.md`, `ART_FORMAT.md`,
`CAMPAIGN_RULES.md`, `EXE_BATTLE_ENGINE.md`) follows the same rules:

- Every fact cites the **function or address** it comes from, and the **build**.
- Each fact is marked **observed** (read in code or seen at runtime), **inferred**
  (our reading of what the code means) or **design choice** (where the remake
  deliberately differs).
- When a later pass corrects a fact, the doc is fixed and the correction is noted,
  so code built on the old reading can be found and updated.

In code, a rule ported from the EXE carries the address in a comment
(`// FUN_0043e7e7: one attack chance per county per week`) and has a unit test
with the original's numbers.

## Turning findings into work

Findings that change how the game should behave become GitHub issues that cite the
doc section and the addresses. Use the `refine-ticket` skill to turn them into an
implementation plan; differences the remake keeps on purpose are decided there and
recorded as design choices.

## Lessons

- **Check a layout against an independent signal, not only a picture.** The 256x256
  cell grid was read transposed at first. A rendered overlay of the blocked cells
  looked plausible, and every test used the same wrong data, so "no unit stands on a
  blocked cell" passed while units walked through trees. A statistical check (is
  blocked-ness predictable from the tile underneath?) settled it in one query:
  about 99% one way, 75% transposed. The code that indexes the grid (`x*0x100+y`)
  confirmed it.
- **Confirm what a function does from its call sites, not its body.** `FUN_00459970`
  switches on the unit type and was first labelled a death cry; its only callers are
  the order handlers, so it is the order acknowledgement. Grep the callers and their
  constant arguments before naming anything.
- **Find UI coordinates through the text and blit routines.** Laying text out by eye
  meant redoing it: every coordinate was already in the arguments at the call sites
  of the text routine (`FUN_0041b640`) and the button routine (`FUN_0045db60`). Start
  there. Cursors were found the same way, by grepping blits at the mouse position.
- **`decompile-all` plus grep beats one tool call per question.** One command
  decompiles everything in about 90 seconds, and the dump stays valid across
  sessions. Per-call decompile or xref requests re-import the binary each time
  unless an MCP session is running.
- **Literal initialisers and static `.data` tables carry most of the design.** Unit
  costs, income, sprite tables, entry points, council arrows and UI rects are all
  set in initialiser functions or arrays. Read those first. Ghidra sometimes splits
  such a function mid-body, and indexes like `county*12+n` have no struct typing, so
  table bases sometimes have to be solved (for example by a symmetry search) and
  checked against the geography.
- **Check the file header first.** `.ART` is a plain PCX and `.WG` a plain WAV; no
  reverse engineering was needed once a header check said so.
