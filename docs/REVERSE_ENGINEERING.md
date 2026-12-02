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
- **Small Python readers** for static tables in the EXE (a PE section/offset reader)
  and for the custom file formats, in `rea-trial/tools/decoders/`.
- **Runtime checks** where reading isn't enough: watching live values in the running
  original (for example a unit's order pointer before and after a move), or patching
  a constant to see what changes.

[`rea-trial/`](../rea-trial/README.md) is a clean-room rebuild made only from these
tools. `rea-trial/work/FORMATS.md` lists every fact it recovered with its source
address, and `rea-trial/work/REA-LOG.md` records how the work went, including what
the tools could not do.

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

Each doc in `docs/` that comes from the EXE (`MAP_FORMAT.md`, `ART_FORMAT.md`,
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
