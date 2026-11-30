# rea-trial: clean-room reconstruction (reference)

An independent rebuild of Dracula (1997), made from the shipped EXE and data files with REA
(reverse-engineering tooling) without reading the main project's code. It is kept here as a
**reference** for porting into the main project (`src/`), not as a second app to maintain.

- `game/`: a self-contained Vite + React + PixiJS + miniplex browser game (own `package.json`,
  tests and asset script). `npm install && npm run assets && npm run dev` inside `game/`.
- `work/FORMATS.md`: every recovered fact with the EXE function or address it comes from, marked
  observed / inferred / design choice. Start here when porting a feature.
- `work/REA-LOG.md`, `work/NOTES.md`: how the facts were found.
- `tools/decoders/`: Python extractors (`extract-gamedata.py` builds `gamedata.json` from the EXE).

Not committed: the CD copies, the Ghidra decompilation (`work/decomp`, regenerate with REA's
`decompile_all`), downloaded tools (Ghidra, JDK, ffmpeg) and the decoded assets.
The CD folders follow the repo convention in `docs/ASSETS.md` (`.cd/`, `.cd-nl/`, ...).
